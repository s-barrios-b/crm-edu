import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import { useNotify, type Identifier } from "ra-core";
import {
  Bold,
  FileText,
  Italic,
  Link as LinkIcon,
  List,
  Loader2,
  Paperclip,
  Save,
  Trash2,
  Underline,
} from "lucide-react";
import type { Contact } from "../types";
import { interpolateEmailTemplate } from "./emailTemplateUtils";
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
import { Textarea } from "@/components/ui/textarea";

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENTS_BYTES = 3 * 1024 * 1024;
const SIGNATURE_STORAGE_KEY = "crm_edu_email_signature";

interface EmailAttachmentItem {
  filename: string;
  contentType: string;
  contentBase64: string;
  size: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () =>
      reject(new Error(`No se pudo leer el archivo ${file.name}`));
    reader.readAsDataURL(file);
  });
}

interface EmailTemplateItem {
  id: number;
  name: string;
  subject: string;
  body_html: string;
  is_shared: boolean;
}

interface ContactEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: Identifier;
  defaultEmail: string;
  contact?: Contact;
}

export const ContactEmailDialog = ({
  open,
  onOpenChange,
  contactId,
  defaultEmail,
  contact,
}: ContactEmailDialogProps) => {
  const notify = useNotify();
  const queryClient = useQueryClient();

  const [emailTo, setEmailTo] = useState(defaultEmail);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  const { data: templates = [] } = useQuery({
    queryKey: ["email-templates"],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch("/api/email-templates", {
        credentials: "include",
      });
      if (!res.ok) return [] as EmailTemplateItem[];
      const body = (await res.json()) as { data?: EmailTemplateItem[] };
      return body.data ?? [];
    },
  });
  const [includeSignature, setIncludeSignature] = useState(true);
  const [editingSignature, setEditingSignature] = useState(false);
  const [emailSignature, setEmailSignature] = useState(() => {
    try {
      return localStorage.getItem(SIGNATURE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [attachments, setAttachments] = useState<EmailAttachmentItem[]>([]);
  const [sendingEmail, setSendingEmail] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEmailTo(defaultEmail);
  }, [defaultEmail]);

  const applyFormat = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    setEmailMessage(editorRef.current.innerHTML);
  };

  const handleInsertLink = () => {
    const url = window.prompt("Ingresa la URL del enlace (https://...):");
    if (url && url.trim()) {
      applyFormat("createLink", url.trim());
    }
  };

  const handleSignatureChange = (value: string) => {
    setEmailSignature(value);
    try {
      localStorage.setItem(SIGNATURE_STORAGE_KEY, value);
    } catch {
      // Ignore storage errors
    }
  };

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      notify(`Máximo ${MAX_ATTACHMENTS} archivos adjuntos por correo.`, {
        type: "warning",
      });
      return;
    }

    const currentBytes = attachments.reduce((sum, a) => sum + a.size, 0);
    const addedBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (currentBytes + addedBytes > MAX_ATTACHMENTS_BYTES) {
      notify("El tamaño total de los adjuntos no puede superar 3 MB.", {
        type: "warning",
      });
      return;
    }

    try {
      const converted = await Promise.all(
        files.map(async (file) => ({
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          contentBase64: await fileToBase64(file),
          size: file.size,
        })),
      );
      setAttachments((prev) => [...prev, ...converted]);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Error al leer los archivos.",
        { type: "error" },
      );
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawHtml = editorRef.current?.innerHTML ?? emailMessage;
    const sanitizedHtml = DOMPurify.sanitize(rawHtml).trim();
    const plainText = (
      editorRef.current?.innerText ?? rawHtml.replace(/<[^>]+>/g, " ")
    ).trim();

    if (!emailTo.trim() || !emailSubject.trim() || !plainText) {
      notify("Completa destinatario, asunto y mensaje.", { type: "warning" });
      return;
    }

    const sanitizedSignature =
      includeSignature && emailSignature.trim()
        ? DOMPurify.sanitize(emailSignature.replace(/\n/g, "<br/>")).trim()
        : undefined;

    setSendingEmail(true);
    try {
      const res = await fetch("/api/email/send", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId,
          to: emailTo.trim(),
          subject: emailSubject.trim(),
          message: plainText,
          html: sanitizedHtml,
          signatureHtml: sanitizedSignature,
          attachments: attachments.map((a) => ({
            filename: a.filename,
            contentType: a.contentType,
            contentBase64: a.contentBase64,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.message || "No se pudo enviar el correo.");
      }

      notify(`Correo enviado a ${emailTo.trim()}.`, { type: "success" });
      onOpenChange(false);
      setEmailSubject("");
      setEmailMessage("");
      setAttachments([]);
      if (editorRef.current) {
        editorRef.current.innerHTML = "";
      }
      await queryClient.invalidateQueries({ queryKey: ["contact_notes"] });
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "Error al enviar correo.",
        { type: "error" },
      );
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => String(t.id) === templateId);
    if (!tpl) return;
    const resolvedSubject = interpolateEmailTemplate(tpl.subject, contact);
    const resolvedHtml = DOMPurify.sanitize(
      interpolateEmailTemplate(tpl.body_html, contact),
    );
    setEmailSubject(resolvedSubject);
    setEmailMessage(resolvedHtml);
    if (editorRef.current) {
      editorRef.current.innerHTML = resolvedHtml;
    }
  };

  const handleSaveAsTemplate = async () => {
    const currentHtml = editorRef.current?.innerHTML || emailMessage;
    if (!emailSubject.trim() || !currentHtml.trim()) {
      notify("Escribe un asunto y un mensaje antes de guardar la plantilla.", {
        type: "warning",
      });
      return;
    }
    const name = window.prompt("Nombre para la plantilla:");
    if (!name?.trim()) return;
    setSavingTemplate(true);
    try {
      const res = await fetch("/api/email-templates", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          subject: emailSubject.trim(),
          body_html: DOMPurify.sanitize(currentHtml),
          is_shared: true,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo guardar la plantilla.");
      }
      await queryClient.invalidateQueries({ queryKey: ["email-templates"] });
      notify("Plantilla guardada correctamente.", { type: "success" });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Error al guardar la plantilla.",
        { type: "error" },
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar correo al contacto</DialogTitle>
          <DialogDescription>
            El correo se enviará al contacto y quedará registrado
            automáticamente en sus notas.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSendEmail} className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="email_template"
                className="flex items-center gap-1.5"
              >
                <FileText className="h-3.5 w-3.5" />
                Plantilla rápida
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={savingTemplate}
                onClick={handleSaveAsTemplate}
              >
                <Save className="h-3.5 w-3.5 mr-1" />
                Guardar como plantilla
              </Button>
            </div>
            <select
              id="email_template"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
            >
              <option value="">Seleccionar plantilla (opcional)...</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} {tpl.is_shared ? "(Compartida)" : "(Personal)"}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email_to">Para</Label>
            <Input
              id="email_to"
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="contacto@ejemplo.com"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email_subject">Asunto</Label>
            <Input
              id="email_subject"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Seguimiento de solicitud"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Mensaje</Label>
            <div className="rounded-md border border-input bg-background">
              <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5 bg-muted/40">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  title="Negrita"
                  onClick={() => applyFormat("bold")}
                >
                  <Bold className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  title="Cursiva"
                  onClick={() => applyFormat("italic")}
                >
                  <Italic className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  title="Subrayado"
                  onClick={() => applyFormat("underline")}
                >
                  <Underline className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  title="Lista con viñetas"
                  onClick={() => applyFormat("insertUnorderedList")}
                >
                  <List className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  title="Insertar enlace"
                  onClick={handleInsertLink}
                >
                  <LinkIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={(e) => setEmailMessage(e.currentTarget.innerHTML)}
                className="min-h-[130px] max-h-[240px] overflow-y-auto px-3 py-2 text-sm focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline [&_a]:text-primary"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border p-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => setIncludeSignature(e.target.checked)}
                  className="rounded border-input"
                />
                Incluir firma
              </label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => setEditingSignature((v) => !v)}
              >
                {editingSignature ? "Ocultar firma" : "Editar firma"}
              </Button>
            </div>
            {editingSignature && (
              <Textarea
                rows={2}
                value={emailSignature}
                onChange={(e) => handleSignatureChange(e.target.value)}
                placeholder="Ej. Sebastián Barrios&#10;Coordinación Académica"
                className="text-xs"
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="email_attachments" className="text-xs">
                Adjuntos (máx. {MAX_ATTACHMENTS} archivos, 3 MB totales)
              </Label>
              <label
                htmlFor="email_attachments"
                className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1 text-xs font-medium cursor-pointer hover:bg-accent"
              >
                <Paperclip className="h-3.5 w-3.5" />
                Adjuntar archivos
              </label>
              <input
                id="email_attachments"
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                onChange={handleFilesSelected}
                className="hidden"
              />
            </div>
            {attachments.length > 0 && (
              <ul className="space-y-1 rounded-md border border-border p-2">
                {attachments.map((att, idx) => (
                  <li
                    key={`${att.filename}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate">
                      {att.filename}{" "}
                      <span className="text-muted-foreground">
                        ({formatFileSize(att.size)})
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-destructive"
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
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
              disabled={sendingEmail}
              className="cursor-pointer"
            >
              {sendingEmail ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Enviando...
                </>
              ) : (
                "Enviar correo"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
