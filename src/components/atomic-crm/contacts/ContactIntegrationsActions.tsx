import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotify, useRecordContext } from "ra-core";
import { Calendar, Loader2, Mail } from "lucide-react";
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
import type { Contact } from "../types";

function getDefaultDate(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  return now.toISOString().slice(0, 10);
}

function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Bogota";
  } catch {
    return "America/Bogota";
  }
}

function formatSlotTime(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("es-CO", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export const ContactIntegrationsActions = () => {
  const record = useRecordContext<Contact>();
  const notify = useNotify();
  const queryClient = useQueryClient();

  const defaultEmail = record?.email_jsonb?.[0]?.email || "";
  const defaultName =
    [record?.first_name, record?.last_name].filter(Boolean).join(" ").trim() ||
    "Contacto";

  // Cal.com dialog state
  const [calOpen, setCalOpen] = useState(false);
  const [calName, setCalName] = useState(defaultName);
  const [calEmail, setCalEmail] = useState(defaultEmail);
  const [calDate, setCalDate] = useState(getDefaultDate);
  const [calNotes, setCalNotes] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [creatingBooking, setCreatingBooking] = useState(false);

  // Resend email dialog state
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailTo, setEmailTo] = useState(defaultEmail);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

  const timeZone = getBrowserTimeZone();

  useEffect(() => {
    setCalName(defaultName);
    setCalEmail(defaultEmail);
    setEmailTo(defaultEmail);
  }, [defaultName, defaultEmail]);

  const fetchSlots = useCallback(
    async (dateStr: string) => {
      if (!dateStr) return;
      setLoadingSlots(true);
      setSlotsError(null);
      setSelectedSlot("");
      try {
        const params = new URLSearchParams({
          date: dateStr,
          timeZone,
        });
        const res = await fetch(`/api/cal/slots?${params.toString()}`, {
          credentials: "include",
        });
        const json = (await res.json().catch(() => ({}))) as {
          slots?: string[];
          message?: string;
        };
        if (!res.ok) {
          throw new Error(
            json.message ||
              "No se pudo consultar la disponibilidad en Cal.com.",
          );
        }
        const list = Array.isArray(json.slots) ? json.slots : [];
        setSlots(list);
        if (list.length > 0) {
          setSelectedSlot(list[0]);
        }
      } catch (error) {
        setSlots([]);
        setSlotsError(
          error instanceof Error
            ? error.message
            : "Error consultando disponibilidad.",
        );
      } finally {
        setLoadingSlots(false);
      }
    },
    [timeZone],
  );

  useEffect(() => {
    if (calOpen) {
      void fetchSlots(calDate);
    }
  }, [calOpen, calDate, fetchSlots]);

  if (!record) return null;

  const handleBookMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calName.trim() || !calEmail.trim() || !selectedSlot) {
      notify("Completa el nombre, correo y selecciona un horario disponible.", {
        type: "warning",
      });
      return;
    }

    setCreatingBooking(true);
    try {
      const res = await fetch("/api/cal/bookings", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: record.id,
          name: calName.trim(),
          email: calEmail.trim(),
          start: selectedSlot,
          timeZone,
          notes: calNotes.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        meetingUrl?: string | null;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.message || "No se pudo agendar la reunión.");
      }

      notify(
        json.meetingUrl
          ? `Reunión agendada en Cal.com. Enlace guardado en las notas del contacto.`
          : "Reunión agendada en Cal.com y registrada en el contacto.",
        { type: "success" },
      );
      setCalOpen(false);
      setCalNotes("");
      await queryClient.invalidateQueries({ queryKey: ["contact_notes"] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Error al agendar reunión en Cal.com.",
        { type: "error" },
      );
    } finally {
      setCreatingBooking(false);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailTo.trim() || !emailSubject.trim() || !emailMessage.trim()) {
      notify("Completa destinatario, asunto y mensaje.", { type: "warning" });
      return;
    }

    setSendingEmail(true);
    try {
      const res = await fetch("/api/email/send", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: record.id,
          to: emailTo.trim(),
          subject: emailSubject.trim(),
          message: emailMessage.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.message || "No se pudo enviar el correo.");
      }

      notify(`Correo enviado a ${emailTo.trim()}.`, {
        type: "success",
      });
      setEmailOpen(false);
      setEmailSubject("");
      setEmailMessage("");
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

  return (
    <>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={() => setCalOpen(true)}
        >
          <Calendar className="w-4 h-4 mr-1.5" />
          Agendar reunión (Cal.com)
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={() => setEmailOpen(true)}
        >
          <Mail className="w-4 h-4 mr-1.5" />
          Enviar correo
        </Button>
      </div>

      {/* Modal Cal.com */}
      <Dialog open={calOpen} onOpenChange={setCalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Agendar reunión con Cal.com</DialogTitle>
            <DialogDescription>
              Consulta tu disponibilidad real en Cal.com y agenda directamente
              con este contacto ({timeZone}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBookMeeting} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cal_name">Nombre del asistente</Label>
                <Input
                  id="cal_name"
                  value={calName}
                  onChange={(e) => setCalName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cal_email">Correo del asistente</Label>
                <Input
                  id="cal_email"
                  type="email"
                  value={calEmail}
                  onChange={(e) => setCalEmail(e.target.value)}
                  placeholder="cliente@ejemplo.com"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cal_date">Fecha</Label>
              <Input
                id="cal_date"
                type="date"
                value={calDate}
                onChange={(e) => setCalDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Horarios disponibles</Label>
              {loadingSlots ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Consultando disponibilidad en Cal.com...
                </div>
              ) : slotsError ? (
                <p className="text-xs text-destructive">{slotsError}</p>
              ) : slots.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No hay horarios disponibles para esta fecha. Prueba con otro
                  día.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto p-1">
                  {slots.map((slot) => (
                    <Button
                      key={slot}
                      type="button"
                      size="sm"
                      variant={selectedSlot === slot ? "default" : "outline"}
                      className="cursor-pointer text-xs"
                      onClick={() => setSelectedSlot(slot)}
                    >
                      {formatSlotTime(slot, timeZone)}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cal_notes">Notas (opcional)</Label>
              <Textarea
                id="cal_notes"
                rows={2}
                placeholder="Tema o agenda de la reunión..."
                value={calNotes}
                onChange={(e) => setCalNotes(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCalOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={creatingBooking || !selectedSlot}
                className="cursor-pointer"
              >
                {creatingBooking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Agendando...
                  </>
                ) : (
                  "Confirmar reunión"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Resend */}
      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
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
              <Label htmlFor="email_message">Mensaje</Label>
              <Textarea
                id="email_message"
                rows={5}
                value={emailMessage}
                onChange={(e) => setEmailMessage(e.target.value)}
                placeholder="Escribe tu mensaje..."
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEmailOpen(false)}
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
    </>
  );
};
