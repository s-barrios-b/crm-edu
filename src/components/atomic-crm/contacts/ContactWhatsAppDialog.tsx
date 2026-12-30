import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, Loader2, MessageCircle } from "lucide-react";
import { useNotify, type Identifier } from "ra-core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { neonQueuedFetch } from "../providers/neon/requestQueue";
import type { Contact } from "../types";
import { interpolateEmailTemplate } from "./emailTemplateUtils";

interface EmailTemplateItem {
  id: number;
  name: string;
  subject: string;
  body_html: string;
  is_shared: boolean;
}

function normalizeWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D+/g, "");
  if (digits.length === 10 && digits.startsWith("3")) {
    return `57${digits}`;
  }
  return digits;
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const ContactWhatsAppDialog = ({
  open,
  onOpenChange,
  contactId,
  defaultPhone,
  contact,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: Identifier;
  defaultPhone: string;
  contact?: Contact;
}) => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPhone(defaultPhone);
  }, [defaultPhone]);

  const { data: templates = [] } = useQuery({
    queryKey: ["email-templates"],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await neonQueuedFetch("/api/email-templates", {
        credentials: "include",
      });
      if (!res.ok) return [] as EmailTemplateItem[];
      const body = (await res.json()) as { data?: EmailTemplateItem[] };
      return body.data ?? [];
    },
  });

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => String(t.id) === templateId);
    if (!tpl) return;
    const interpolated = interpolateEmailTemplate(tpl.body_html, contact);
    setMessage(htmlToPlainText(interpolated));
  };

  const handleOpenWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeWhatsAppPhone(phone);
    if (normalized.length < 10) {
      notify(
        "Ingresa un número de WhatsApp válido (incluye código de país o celular de 10 dígitos).",
        {
          type: "warning",
        },
      );
      return;
    }
    if (!message.trim()) {
      notify("Escribe un mensaje antes de abrir WhatsApp.", {
        type: "warning",
      });
      return;
    }

    const waUrl = `https://wa.me/${normalized}?text=${encodeURIComponent(message.trim())}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");

    setSubmitting(true);
    try {
      const res = await neonQueuedFetch("/api/email/whatsapp-log", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId,
          phone: `+${normalized}`,
          message: message.trim(),
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(
          errBody.message || "No se pudo registrar la nota de WhatsApp.",
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["contact_notes"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      notify("WhatsApp abierto y seguimiento registrado en las notas.", {
        type: "success",
      });
      setMessage("");
      setSelectedTemplateId("");
      onOpenChange(false);
    } catch (err) {
      notify(
        err instanceof Error
          ? `WhatsApp se abrió, pero falló el registro: ${err.message}`
          : "WhatsApp se abrió, pero no se pudo registrar la nota.",
        {
          type: "warning",
        },
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-600" />
            Enviar mensaje por WhatsApp
          </DialogTitle>
          <DialogDescription>
            Abre WhatsApp Web o la app con el mensaje prellenado y registra
            automáticamente el seguimiento en las notas del contacto.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleOpenWhatsApp} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="wa_phone">Número de WhatsApp</Label>
            <Input
              id="wa_phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej.: 3001234567 o +573001234567"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wa_template" className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              Plantilla rápida
            </Label>
            <Select
              value={selectedTemplateId || "__none__"}
              onValueChange={(val) =>
                handleSelectTemplate(!val || val === "__none__" ? "" : val)
              }
            >
              <SelectTrigger
                id="wa_template"
                className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none"
              >
                <SelectValue placeholder="Seleccionar plantilla (opcional)..." />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-md">
                <SelectItem value="__none__" className="rounded-md text-sm">
                  Seleccionar plantilla (opcional)...
                </SelectItem>
                {templates.map((tpl) => (
                  <SelectItem
                    key={tpl.id}
                    value={String(tpl.id)}
                    className="rounded-md text-sm"
                  >
                    {tpl.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wa_message">Mensaje</Label>
            <Textarea
              id="wa_message"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Hola, te escribimos desde Posgrados CUC..."
              required
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <ExternalLink className="h-4 w-4 mr-1.5" />
              )}
              Abrir WhatsApp y registrar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
