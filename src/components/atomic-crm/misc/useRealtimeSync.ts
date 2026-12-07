import { useQueryClient } from "@tanstack/react-query";
import { useGetIdentity, useNotify, useRefresh } from "ra-core";
import { useCallback, useEffect, useRef } from "react";

interface SyncEvent {
  id?: number;
  sales_id: number | null;
  entity_type: string;
  entity_id: number;
  action: string;
  changes_json?: Record<string, unknown> | null;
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
  periods: "periodo",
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
  const refresh = useRefresh();
  const { identity } = useGetIdentity();
  const bcRef = useRef<BroadcastChannel | null>(null);

  const applySyncEvents = useCallback(
    async (events: SyncEvent[], showToast = true) => {
      if (events.length === 0) return;

      const keysToInvalidate = new Set<string>();
      for (const ev of events) {
        if (
          ev.entity_type === "contacts" ||
          ev.entity_type === "contact_notes"
        ) {
          keysToInvalidate.add("contacts");
          keysToInvalidate.add("contacts_summary");
          keysToInvalidate.add("contact_notes");
          keysToInvalidate.add("applicant-checklist");
          keysToInvalidate.add("deals");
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
        } else if (ev.entity_type === "periods") {
          keysToInvalidate.add("periods");
          keysToInvalidate.add("deals");
          keysToInvalidate.add("contacts");
          keysToInvalidate.add("contacts_summary");
        } else {
          keysToInvalidate.add(ev.entity_type);
        }
        keysToInvalidate.add("activity_log");
        keysToInvalidate.add("audit-logs");
        keysToInvalidate.add("reports-summary");
      }

      await Promise.all(
        Array.from(keysToInvalidate).map((key) =>
          queryClient.invalidateQueries({
            queryKey: [key],
            refetchType: "active",
          }),
        ),
      );
      refresh();

      if (showToast && identity?.id) {
        const externalEvents = events.filter(
          (e) =>
            e.sales_id != null && Number(e.sales_id) !== Number(identity.id),
        );
        if (externalEvents.length > 0) {
          const latest = externalEvents[externalEvents.length - 1];
          const actor = latest.sales_name || "Un compañero";
          const verb = ACTION_VERBS[latest.action] || "actualizó";
          const entity =
            ENTITY_LABELS[latest.entity_type] || latest.entity_type;
          notify(`${actor} ${verb} ${entity} #${latest.entity_id}`, {
            type: "info",
          });
        }
      }
    },
    [identity?.id, notify, queryClient, refresh],
  );

  useEffect(() => {
    if (!enabled || !identity?.id) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    if (typeof BroadcastChannel !== "undefined") {
      bcRef.current = new BroadcastChannel("crm_edu_sync");
      bcRef.current.onmessage = (msg) => {
        if (msg.data && typeof msg.data === "object") {
          void applySyncEvents([msg.data as SyncEvent], false);
        }
      };
    }

    const connectPusher = async () => {
      try {
        const cfgRes = await fetch("/api/sync/config", {
          credentials: "include",
        });
        if (!cfgRes.ok || cancelled) return;
        const cfg = (await cfgRes.json()) as {
          enabled?: boolean;
          key?: string;
          cluster?: string;
        };
        if (!cfg.enabled || !cfg.key || !cfg.cluster || cancelled) return;

        const wsUrl = `wss://ws-${cfg.cluster}.pusher.com/app/${cfg.key}?protocol=7&client=js&version=8.4.0&flash=false`;
        ws = new WebSocket(wsUrl);

        ws.onmessage = (msgEvent) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(String(msgEvent.data)) as {
              event?: string;
              data?: string | Record<string, unknown>;
            };

            if (payload.event === "pusher:connection_established") {
              ws?.send(
                JSON.stringify({
                  event: "pusher:subscribe",
                  data: { channel: "crm-edu" },
                }),
              );
              if (pingTimer) window.clearInterval(pingTimer);
              pingTimer = window.setInterval(() => {
                if (ws?.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ event: "pusher:ping", data: {} }));
                }
              }, 25_000);
            } else if (payload.event === "crm-change" && payload.data) {
              const eventData =
                typeof payload.data === "string"
                  ? (JSON.parse(payload.data) as SyncEvent)
                  : (payload.data as unknown as SyncEvent);
              void applySyncEvents([eventData], true);
              bcRef.current?.postMessage(eventData);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = () => {
          if (pingTimer) {
            window.clearInterval(pingTimer);
            pingTimer = null;
          }
          if (!cancelled) {
            reconnectTimer = window.setTimeout(() => {
              void connectPusher();
            }, 3000);
          }
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => {
            void connectPusher();
          }, 5000);
        }
      }
    };

    void connectPusher();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      ws?.close();
      bcRef.current?.close();
      bcRef.current = null;
    };
  }, [applySyncEvents, enabled, identity?.id]);
}
