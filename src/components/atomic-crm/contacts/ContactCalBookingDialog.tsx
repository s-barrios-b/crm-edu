import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotify, type Identifier } from "ra-core";
import { Loader2 } from "lucide-react";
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
import { neonQueuedFetch } from "../providers/neon/requestQueue";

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

interface ContactCalBookingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: Identifier;
  defaultName: string;
  defaultEmail: string;
}

export const ContactCalBookingDialog = ({
  open,
  onOpenChange,
  contactId,
  defaultName,
  defaultEmail,
}: ContactCalBookingDialogProps) => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const timeZone = getBrowserTimeZone();

  const [calName, setCalName] = useState(defaultName);
  const [calEmail, setCalEmail] = useState(defaultEmail);
  const [calDate, setCalDate] = useState(getDefaultDate);
  const [calNotes, setCalNotes] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [creatingBooking, setCreatingBooking] = useState(false);

  useEffect(() => {
    setCalName(defaultName);
    setCalEmail(defaultEmail);
  }, [defaultName, defaultEmail]);

  const fetchSlots = useCallback(
    async (dateStr: string, signal?: AbortSignal) => {
      if (!dateStr) return;
      setLoadingSlots(true);
      setSlotsError(null);
      setSelectedSlot("");
      try {
        const params = new URLSearchParams({ date: dateStr, timeZone });
        const res = await neonQueuedFetch(
          `/api/cal/slots?${params.toString()}`,
          {
            credentials: "include",
            signal,
          },
        );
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
        if (signal?.aborted) return;
        setSlots(list);
        if (list.length > 0) {
          setSelectedSlot(list[0]);
        }
      } catch (error) {
        if (signal?.aborted) return;
        setSlots([]);
        setSlotsError(
          error instanceof Error
            ? error.message
            : "Error consultando disponibilidad.",
        );
      } finally {
        if (!signal?.aborted) {
          setLoadingSlots(false);
        }
      }
    },
    [timeZone],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetchSlots(calDate, controller.signal);
    return () => controller.abort();
  }, [open, calDate, fetchSlots]);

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
      const res = await neonQueuedFetch("/api/cal/bookings", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId,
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
          ? "Reunión agendada en Cal.com. Enlace guardado en las notas del contacto."
          : "Reunión agendada en Cal.com y registrada en el contacto.",
        { type: "success" },
      );
      onOpenChange(false);
      setCalNotes("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["contact_notes"] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["contacts"] }),
      ]);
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Agendar reunión con Cal.com</DialogTitle>
          <DialogDescription>
            Consulta tu disponibilidad real en Cal.com y agenda directamente con
            este contacto ({timeZone}).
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
              onClick={() => onOpenChange(false)}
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
  );
};
