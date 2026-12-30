import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";
import { assertDeletionRequestAllowed } from "../periodGuard.js";
import {
  deleteObjectFromR2,
  isR2Configured,
  releaseStorageQuota,
  sanitizeStorageKey,
} from "../storage.js";

export const DELETABLE_ENTITY_TYPES = new Set([
  "contacts",
  "companies",
  "deals",
  "tasks",
  "contact_notes",
  "deal_notes",
]);

export function normalizeDeletableEntityType(resource: string): string | null {
  if (resource === "contacts_summary") return "contacts";
  if (resource === "companies_summary") return "companies";
  return DELETABLE_ENTITY_TYPES.has(resource) ? resource : null;
}

async function cleanupNoteAttachmentsAfterApprove(
  db: Pool,
  attachments: unknown,
): Promise<void> {
  if (!isR2Configured() || !Array.isArray(attachments)) return;

  const keys = (attachments as Array<{ path?: string }>)
    .map((a) => (a?.path ? sanitizeStorageKey(a.path) : null))
    .filter((k): k is string => Boolean(k));

  for (const key of keys) {
    try {
      const { rows: refs } = await db.query<{ ref_count: number }>(
        `SELECT (
           (SELECT count(*) FROM public.contact_notes cn, unnest(cn.attachments) a WHERE a->>'path' = $1) +
           (SELECT count(*) FROM public.deal_notes dn, unnest(dn.attachments) a WHERE a->>'path' = $1) +
           (SELECT count(*) FROM public.applicant_checklist ac WHERE ac.attachment_key = $1)
         )::int AS ref_count`,
        [key],
      );
      if (Number(refs[0]?.ref_count ?? 0) === 0) {
        await deleteObjectFromR2(key);
        await releaseStorageQuota(db, key);
      }
    } catch (err) {
      console.warn("[R2 Cleanup Error]", key, err);
    }
  }
}

export async function handleDeletionRequestsRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/deletion-requests")) {
    return null;
  }

  // POST /api/deletion-requests — Any authenticated user requests deletion (hides record immediately)
  if (apiPath === "/deletion-requests" && req.method === "POST") {
    const body = (await req.json()) as {
      entity_type?: string;
      entity_id?: number | string;
      entity_label?: string;
      reason?: string;
    };

    const entityType = normalizeDeletableEntityType(
      body.entity_type?.trim() ?? "",
    );
    const entityId = Number(body.entity_id);

    if (!entityType || !Number.isInteger(entityId) || entityId <= 0) {
      return jsonResponse(
        { message: "Tipo de entidad e ID válidos son requeridos." },
        400,
      );
    }

    const periodBlocked = await assertDeletionRequestAllowed(
      db,
      entityType,
      entityId,
      currentSale,
    );
    if (periodBlocked) return periodBlocked;

    const { rows: existing } = await db.query<{ id: number }>(
      `SELECT id FROM public.deletion_requests
       WHERE entity_type = $1 AND entity_id = $2 AND status = 'pending'
       LIMIT 1`,
      [entityType, entityId],
    );
    if (existing[0]) {
      return jsonResponse(
        {
          message:
            "Ya existe una solicitud de eliminación pendiente para este registro.",
        },
        409,
      );
    }

    const reason = body.reason?.trim() || null;
    const entityLabel =
      body.entity_label?.trim() || `${entityType} #${entityId}`;

    const { rows } = await db.query(
      `INSERT INTO public.deletion_requests (entity_type, entity_id, entity_label, requested_by, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING *`,
      [entityType, entityId, entityLabel, currentSale.id, reason],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType,
      entityId,
      action: "deletion_requested",
      changes: { reason, entity_label: entityLabel },
    });

    return jsonResponse({ data: rows[0] }, 201);
  }

  // GET /api/deletion-requests — Admin lists deletion requests
  if (apiPath === "/deletion-requests" && req.method === "GET") {
    if (!currentSale.administrator) {
      return jsonResponse(
        {
          message:
            "Solo el administrador puede consultar solicitudes de eliminación.",
        },
        403,
      );
    }

    const status = url.searchParams.get("status")?.trim() || "pending";
    const whereClause = status === "all" ? "" : "WHERE dr.status = $1";
    const params = status === "all" ? [] : [status];

    const { rows } = await db.query(
      `SELECT dr.*,
              coalesce(req_s.first_name || ' ' || req_s.last_name, 'Usuario') AS requested_by_name,
              req_s.email AS requested_by_email,
              CASE WHEN rev_s.id IS NOT NULL
                   THEN rev_s.first_name || ' ' || rev_s.last_name
                   ELSE NULL END AS reviewed_by_name
       FROM public.deletion_requests dr
       LEFT JOIN public.sales req_s ON req_s.id = dr.requested_by
       LEFT JOIN public.sales rev_s ON rev_s.id = dr.reviewed_by
       ${whereClause}
       ORDER BY dr.created_at DESC, dr.id DESC
       LIMIT 200`,
      params,
    );

    return jsonResponse({ data: rows });
  }

  // POST /api/deletion-requests/:id/approve | /reject (Admin only)
  const match = apiPath.match(/^\/deletion-requests\/(\d+)\/(approve|reject)$/);
  if (match && req.method === "POST") {
    if (!currentSale.administrator) {
      return jsonResponse(
        {
          message:
            "Solo el administrador puede resolver solicitudes de eliminación.",
        },
        403,
      );
    }

    const requestId = Number(match[1]);
    const decision = match[2];

    const { rows: reqRows } = await db.query<{
      id: number;
      entity_type: string;
      entity_id: number;
      entity_label: string | null;
      status: string;
    }>(`SELECT * FROM public.deletion_requests WHERE id = $1 LIMIT 1`, [
      requestId,
    ]);

    const deletionReq = reqRows[0];
    if (!deletionReq) {
      return jsonResponse({ message: "Solicitud no encontrada." }, 404);
    }
    if (deletionReq.status !== "pending") {
      return jsonResponse(
        { message: "Esta solicitud ya fue resuelta anteriormente." },
        400,
      );
    }

    const entityType = normalizeDeletableEntityType(deletionReq.entity_type);
    if (!entityType) {
      return jsonResponse({ message: "Entidad inválida en solicitud." }, 400);
    }

    if (decision === "approve") {
      const useTx = typeof db.connect === "function";
      const client = useTx ? await db.connect() : null;
      const exec = client ?? db;
      let deletedAttachments: unknown = null;
      let updatedRow: unknown = null;
      try {
        if (client) await client.query("BEGIN");
        const { rows: updated } = await exec.query(
          `UPDATE public.deletion_requests
           SET status = 'approved', reviewed_by = $1, reviewed_at = now()
           WHERE id = $2 AND status = 'pending'
           RETURNING *`,
          [currentSale.id, requestId],
        );
        if (!updated[0]) {
          if (client) await client.query("ROLLBACK");
          return jsonResponse(
            { message: "Esta solicitud ya fue resuelta anteriormente." },
            409,
          );
        }
        updatedRow = updated[0];

        const { rows: deletedRows } = await exec.query(
          `DELETE FROM public."${entityType}" WHERE "id" = $1 RETURNING *`,
          [deletionReq.entity_id],
        );
        if (
          deletedRows[0] &&
          (entityType === "contact_notes" || entityType === "deal_notes")
        ) {
          deletedAttachments = deletedRows[0].attachments;
        }

        if (client) await client.query("COMMIT");
      } catch (err) {
        if (client) await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client?.release();
      }

      if (deletedAttachments) {
        await cleanupNoteAttachmentsAfterApprove(db, deletedAttachments);
      }

      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType,
        entityId: deletionReq.entity_id,
        action: "deletion_approved",
        changes: {
          request_id: requestId,
          entity_label: deletionReq.entity_label,
        },
      });

      return jsonResponse({ data: updatedRow });
    }

    // Reject & restore visibility
    const { rows: updated } = await db.query(
      `UPDATE public.deletion_requests
       SET status = 'rejected', reviewed_by = $1, reviewed_at = now()
       WHERE id = $2
       RETURNING *`,
      [currentSale.id, requestId],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType,
      entityId: deletionReq.entity_id,
      action: "deletion_rejected",
      changes: {
        request_id: requestId,
        entity_label: deletionReq.entity_label,
      },
    });

    return jsonResponse({ data: updated[0] });
  }

  return null;
}
