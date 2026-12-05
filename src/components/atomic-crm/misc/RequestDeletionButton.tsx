/* eslint-disable react-refresh/only-export-components */
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { useNotify, useRedirect } from "ra-core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const REQUESTABLE_DELETE_RESOURCES = new Set([
  "contacts",
  "companies",
  "deals",
  "tasks",
  "contact_notes",
  "deal_notes",
]);

export async function submitDeletionRequest(params: {
  entityType: string;
  entityId: string | number;
  entityLabel?: string;
  reason?: string;
}) {
  const res = await fetch("/api/deletion-requests", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      entity_type: params.entityType,
      entity_id: params.entityId,
      entity_label: params.entityLabel,
      reason: params.reason,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) {
    throw new Error(
      body.message || "No se pudo enviar la solicitud de eliminación.",
    );
  }
  return body;
}

export interface RequestDeletionButtonProps {
  entityType: string;
  entityId: string | number;
  entityLabel?: string;
  redirectTo?: string | false;
  size?: "default" | "sm" | "lg" | "icon";
  variant?:
    "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
  className?: string;
}

export const RequestDeletionButton = ({
  entityType,
  entityId,
  entityLabel,
  redirectTo = "list",
  size,
  variant = "outline",
  className = "cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive!",
}: RequestDeletionButtonProps) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const notify = useNotify();
  const redirect = useRedirect();
  const queryClient = useQueryClient();

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await submitDeletionRequest({
        entityType,
        entityId,
        entityLabel,
        reason: reason.trim() || undefined,
      });
      await queryClient.invalidateQueries();
      notify(
        "Solicitud enviada al administrador. El registro se ocultó de la vista.",
        { type: "info" },
      );
      setOpen(false);
      setReason("");
      if (redirectTo !== false) {
        redirect(redirectTo, entityType);
      }
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Error al enviar la solicitud.",
        { type: "error" },
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
        Solicitar eliminación
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Solicitar eliminación al administrador</DialogTitle>
            <DialogDescription>
              Este registro se ocultará inmediatamente de la vista hasta que un
              administrador apruebe su eliminación definitiva o decida
              restaurarlo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="deletion-reason">Motivo (opcional)</Label>
            <Textarea
              id="deletion-reason"
              placeholder="Ej.: Contacto duplicado o datos de prueba..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirm}
              disabled={submitting}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : null}
              Enviar solicitud
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
