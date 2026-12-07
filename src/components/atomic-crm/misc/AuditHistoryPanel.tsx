import { useQuery } from "@tanstack/react-query";
import { History, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RelativeDate } from "./RelativeDate";

interface AuditLogEntry {
  id: number;
  sales_id: number | null;
  entity_type: string;
  entity_id: number;
  action: string;
  changes_json: Record<string, unknown> | null;
  created_at: string;
  sales_name: string;
  sales_email: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  create: "Creación",
  update: "Actualización",
  delete: "Eliminación",
  deletion_requested: "Solicitud de eliminación",
  deletion_approved: "Eliminación aprobada",
  deletion_rejected: "Eliminación rechazada",
  email_sent: "Correo enviado",
  whatsapp_sent: "WhatsApp enviado",
  cal_booking: "Reunión agendada (Cal.com)",
  merge: "Fusión de contactos",
  web_lead_captured: "Captado por formulario web",
  checklist_updated: "Checklist documental actualizado",
  stage_changed: "Cambio de etapa en el embudo",
  deal_created: "Proceso creado en el embudo",
};

function formatChangesDetail(
  action: string,
  changes?: Record<string, unknown> | null,
): string | null {
  if (!changes || Object.keys(changes).length === 0) return null;
  if (action === "email_sent") {
    const subject = changes.subject ? `Asunto: ${changes.subject}` : "";
    const to = changes.to ? `Para: ${changes.to}` : "";
    return [to, subject].filter(Boolean).join(" · ") || null;
  }
  if (action === "cal_booking") {
    const start = changes.start ? `Inicio: ${changes.start}` : "";
    return start || null;
  }
  if (Array.isArray(changes.fields) && changes.fields.length > 0) {
    return `Campos: ${(changes.fields as string[]).join(", ")}`;
  }
  if (changes.reason) {
    return `Motivo: ${String(changes.reason)}`;
  }
  if (changes.merged_from_contact_id) {
    return `Fusionado desde contacto #${changes.merged_from_contact_id}`;
  }
  return null;
}

export const AuditHistoryPanel = ({
  entityType,
  entityId,
}: {
  entityType: "contacts" | "deals" | "companies";
  entityId: string | number;
}) => {
  const { data, isPending } = useQuery({
    queryKey: ["audit-logs", entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/audit?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(String(entityId))}`,
        { credentials: "include" },
      );
      if (!res.ok) return [] as AuditLogEntry[];
      const body = (await res.json()) as { data?: AuditLogEntry[] };
      return body.data ?? [];
    },
  });

  if (isPending) {
    return (
      <div className="flex items-center gap-2 py-6 justify-center text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando historial...
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
        <History className="h-5 w-5 opacity-60" />
        Aún no hay eventos registrados en el historial.
      </div>
    );
  }

  return (
    <ol className="relative border-l border-border ml-3 my-4 space-y-4">
      {data.map((entry) => {
        const detail = formatChangesDetail(entry.action, entry.changes_json);
        return (
          <li key={entry.id} className="ml-5">
            <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border border-background bg-primary" />
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs">
                {ACTION_LABELS[entry.action] ?? entry.action}
              </Badge>
              <span className="text-sm font-medium">{entry.sales_name}</span>
              <span className="text-xs text-muted-foreground">
                <RelativeDate date={entry.created_at} />
              </span>
            </div>
            {detail ? (
              <p className="text-xs text-muted-foreground mt-1">{detail}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
};
