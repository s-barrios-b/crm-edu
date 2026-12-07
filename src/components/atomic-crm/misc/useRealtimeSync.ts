import { useQueryClient } from "@tanstack/react-query";
import { useGetIdentity, useNotify } from "ra-core";
import { useEffect, useRef } from "react";

interface SyncEvent {
  id: number;
  sales_id: number | null;
  entity_type: string;
  entity_id: number;
  action: string;
  changes_json: Record<string, unknown> | null;
  sales_name: string | null;
}

const ENTITY_LABELS: Record<string, string> = {
  contacts: "contacto",
  deals: "proceso",
  companies: "institución",
  contact_notes: "nota",
  deal_notes: "nota de proceso",
  tasks: "tarea",
  custom_fields: "variable",
  email_templates: "plantilla",
};

const ACTION_VERBS: Record<string, string> = {
  create: "creó",
  update: "actualizó",
  delete: "eliminó",
  stage_changed: "cambió la etapa de",
  deal_created: "creó el proceso de",
  checklist_updated: "actualizó el checklist de",
  email_sent: "envió un correo a",
  whatsapp_sent: "registró WhatsApp en",
  cal_booking: "agendó reunión con",
};

export function useRealtimeSync(enabled = true) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { identity } = useGetIdentity();
  const sinceIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !identity?.id) return;

    let cancelled = false;

    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const qs =
          sinceIdRef.current !== null ? `?sinceId=${sinceIdRef.current}` : "";
        const res = await fetch(`/api/sync/events${qs}`, {
          credentials: "include",
        });
        if (!res.ok || cancelled) return;
        const body = (await res.json()) as {
          latestId?: number;
          events?: SyncEvent[];
        };
        if (typeof body.latestId === "number") {
          sinceIdRef.current = body.latestId;
        }
        const events = body.events ?? [];
        if (events.length === 0) return;

        const externalEvents = events.filter(
          (e) =>
            e.sales_id != null && Number(e.sales_id) !== Number(identity.id),
        );
        if (externalEvents.length === 0) return;

        const keysToInvalidate = new Set<string>();
        for (const ev of externalEvents) {
          if (
            ev.entity_type === "contacts" ||
            ev.entity_type === "contact_notes"
          ) {
            keysToInvalidate.add("contacts");
            keysToInvalidate.add("contacts_summary");
            keysToInvalidate.add("contact_notes");
            keysToInvalidate.add("applicant-checklist");
          } else if (
            ev.entity_type === "deals" ||
            ev.entity_type === "deal_notes"
          ) {
            keysToInvalidate.add("deals");
            keysToInvalidate.add("contacts");
            keysToInvalidate.add("contacts_summary");
            keysToInvalidate.add("deal_notes");
          } else if (ev.entity_type === "custom_fields") {
            keysToInvalidate.add("custom-fields");
            keysToInvalidate.add("custom-fields-admin");
          } else {
            keysToInvalidate.add(ev.entity_type);
          }
          keysToInvalidate.add("activity_log");
          keysToInvalidate.add("audit-logs");
          keysToInvalidate.add("reports-summary");
        }

        await Promise.all(
          Array.from(keysToInvalidate).map((key) =>
            queryClient.invalidateQueries({ queryKey: [key] }),
          ),
        );

        const latest = externalEvents[externalEvents.length - 1];
        const actor = latest.sales_name || "Un compañero";
        const verb = ACTION_VERBS[latest.action] || "actualizó";
        const entity = ENTITY_LABELS[latest.entity_type] || latest.entity_type;
        notify(`${actor} ${verb} ${entity} #${latest.entity_id}`, {
          type: "info",
        });
      } catch {
        // Silent retry on next interval
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 8000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, identity?.id, notify, queryClient]);
}
