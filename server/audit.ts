import type { Pool } from "@neondatabase/serverless";
import { jsonResponse, type SessionSale } from "./auth.js";
import { isEntityReadableBySale } from "./periodGuard.js";
import { PUSHER_PRIVATE_CHANNEL, triggerPusherEvent } from "./pusher.js";

export interface AuditLogInput {
  salesId: number | null;
  entityType: string;
  entityId: number | string;
  action: string;
  changes?: Record<string, unknown>;
}

const VALID_AUDIT_ENTITIES = new Set([
  "contacts",
  "companies",
  "deals",
  "tasks",
  "contact_notes",
  "deal_notes",
  "sales",
  "custom_fields",
  "email_templates",
  "periods",
  "saved_views",
]);

export async function recordAuditLog(
  db: Pool,
  input: AuditLogInput,
): Promise<void> {
  const numericId = Number(input.entityId);
  if (!Number.isFinite(numericId)) return;

  try {
    await db.query(
      `INSERT INTO public.audit_logs (sales_id, entity_type, entity_id, action, changes_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        input.salesId,
        input.entityType,
        numericId,
        input.action,
        JSON.stringify(input.changes ?? {}),
      ],
    );
    let salesName: string | null = null;
    if (input.salesId != null) {
      const { rows: saleRows } = await db.query<{ name: string | null }>(
        `SELECT NULLIF(trim(concat_ws(' ', first_name, last_name)), '') AS name
         FROM public.sales WHERE id = $1 LIMIT 1`,
        [input.salesId],
      );
      salesName = saleRows[0]?.name ?? null;
    }

    // Fire with bounded timeout so external Pusher latency cannot stall CRM writes
    void triggerPusherEvent(PUSHER_PRIVATE_CHANNEL, "crm-change", {
      sales_id: input.salesId,
      sales_name: salesName,
      entity_type: input.entityType,
      entity_id: numericId,
      action: input.action,
      changes_json: input.changes ?? {},
    }).catch(() => undefined);
  } catch (error) {
    // Non-blocking: audit failures must never break the main CRM operation
    console.warn("[Audit Log Error]", error);
  }
}

export async function handleAuditRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (apiPath !== "/audit" || req.method !== "GET") {
    return null;
  }

  const entityType = url.searchParams.get("entityType")?.trim() ?? "";
  const entityId = Number(url.searchParams.get("entityId"));
  const limit = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get("limit") ?? 50)),
  );
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));

  if (!VALID_AUDIT_ENTITIES.has(entityType) || !Number.isInteger(entityId)) {
    return jsonResponse(
      { message: "Parámetros entityType y entityId válidos son requeridos." },
      400,
    );
  }

  const allowed = await isEntityReadableBySale(
    db,
    entityType,
    entityId,
    currentSale,
  );
  if (!allowed) {
    return jsonResponse({ message: "Record not found" }, 404);
  }

  const { rows } = await db.query(
    `SELECT a.id,
            a.sales_id,
            a.entity_type,
            a.entity_id,
            a.action,
            a.changes_json,
            a.created_at,
            coalesce(s.first_name || ' ' || s.last_name, 'Sistema') AS sales_name,
            s.email AS sales_email
     FROM public.audit_logs a
     LEFT JOIN public.sales s ON s.id = a.sales_id
     WHERE a.entity_type = $1 AND a.entity_id = $2
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $3 OFFSET $4`,
    [entityType, entityId, limit, offset],
  );

  return jsonResponse({ data: rows });
}
