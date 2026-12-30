import type { Pool } from "@neondatabase/serverless";
import { jsonResponse, type SessionSale } from "../auth.js";
import { isEntityReadableBySale } from "../periodGuard.js";
import {
  getPusherPublicConfig,
  PUSHER_PRIVATE_CHANNEL,
  signPusherChannelAuth,
} from "../pusher.js";
import { parseJsonBody } from "../security.js";

export async function handleSyncRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (apiPath === "/sync/config" && req.method === "GET") {
    const res = jsonResponse(getPusherPublicConfig());
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  // POST /api/pusher/auth — Authenticate private Pusher channel subscriptions
  if (apiPath === "/pusher/auth" && req.method === "POST") {
    const body = await parseJsonBody<{
      socket_id?: string;
      channel_name?: string;
    }>(req);
    const socketId = body?.socket_id?.trim() || "";
    const channelName = body?.channel_name?.trim() || "";

    if (!socketId || channelName !== PUSHER_PRIVATE_CHANNEL) {
      return jsonResponse({ message: "Canal o socket_id inválido." }, 403);
    }

    const auth = signPusherChannelAuth(socketId, channelName);
    if (!auth) {
      return jsonResponse(
        { message: "Pusher no está configurado en el servidor." },
        501,
      );
    }

    return jsonResponse({ auth }, 200, { "Cache-Control": "no-store" });
  }

  if (apiPath !== "/sync/events" || req.method !== "GET") {
    return null;
  }

  const sinceIdRaw = url.searchParams.get("sinceId")?.trim();
  const sinceId =
    sinceIdRaw && /^\d+$/.test(sinceIdRaw) ? Number(sinceIdRaw) : null;

  if (sinceId === null) {
    const { rows } = await db.query<{ max_id: number | null }>(
      `SELECT max(id)::bigint AS max_id FROM public.audit_logs`,
    );
    const res = jsonResponse({
      latestId: Number(rows[0]?.max_id ?? 0),
      events: [],
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const { rows } = await db.query<{
    id: number;
    sales_id: number | null;
    entity_type: string;
    entity_id: number;
    action: string;
    changes_json: Record<string, unknown> | null;
    created_at: string;
    sales_name: string | null;
  }>(
    `SELECT
       a.id,
       a.sales_id,
       a.entity_type,
       a.entity_id,
       a.action,
       a.changes_json,
       a.created_at,
       NULLIF(trim(concat_ws(' ', s.first_name, s.last_name)), '') AS sales_name
     FROM public.audit_logs a
     LEFT JOIN public.sales s ON s.id = a.sales_id
     WHERE a.id > $1
     ORDER BY a.id ASC
     LIMIT 50`,
    [sinceId],
  );

  const latestId = rows.length > 0 ? Number(rows[rows.length - 1].id) : sinceId;

  const visibleEvents = currentSale.administrator
    ? rows
    : (
        await Promise.all(
          rows.map(async (ev) => ({
            ev,
            allowed: await isEntityReadableBySale(
              db,
              ev.entity_type,
              ev.entity_id,
              currentSale,
            ),
          })),
        )
      )
        .filter((x) => x.allowed)
        .map((x) => x.ev);

  const res = jsonResponse({
    latestId,
    events: visibleEvents,
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
