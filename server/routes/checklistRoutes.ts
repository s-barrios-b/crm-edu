import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";
import {
  assertContactWritableBySale,
  isEntityReadableBySale,
} from "../periodGuard.js";
import {
  deleteObjectFromR2,
  isR2Configured,
  releaseStorageQuota,
  sanitizeStorageKey,
} from "../storage.js";

export const BASE_CHECKLIST_ITEMS: ReadonlyArray<{
  item_key: string;
  label: string;
}> = [
  { item_key: "hoja_vida", label: "Hoja de vida actualizada" },
  {
    item_key: "diploma_pregrado",
    label: "Diploma o acta de grado de pregrado",
  },
  { item_key: "certificado_notas", label: "Certificado oficial de notas" },
  { item_key: "documento_identidad", label: "Documento de identidad" },
  {
    item_key: "comprobante_inscripcion",
    label: "Comprobante de pago de inscripción",
  },
  { item_key: "entrevista_admision", label: "Entrevista de admisión" },
];

interface ChecklistDbRow {
  id: number;
  contact_id: number;
  item_key: string;
  label: string;
  completed: boolean;
  attachment_key: string | null;
  attachment_title: string | null;
  updated_by: number | null;
  updated_at: string;
}

function buildAttachmentUrl(attachmentKey: string | null): string | null {
  if (!attachmentKey) return null;
  if (
    attachmentKey.startsWith("data:") ||
    attachmentKey.startsWith("http://") ||
    attachmentKey.startsWith("https://") ||
    attachmentKey.startsWith("/api/storage/")
  ) {
    return attachmentKey;
  }
  return `/api/storage/${attachmentKey}`;
}

async function cleanupOrphanedChecklistAttachment(
  db: Pool,
  oldKey: string | null,
): Promise<void> {
  if (!oldKey || !isR2Configured()) return;
  if (oldKey.startsWith("data:") || oldKey.startsWith("http")) return;
  const key = sanitizeStorageKey(
    oldKey.startsWith("/api/storage/")
      ? oldKey.slice("/api/storage/".length)
      : oldKey,
  );
  if (!key) return;
  try {
    const { rows } = await db.query<{ ref_count: number }>(
      `SELECT (
         (SELECT count(*) FROM public.applicant_checklist WHERE attachment_key = $1) +
         (SELECT count(*) FROM public.contact_notes cn, unnest(cn.attachments) a WHERE a->>'path' = $1) +
         (SELECT count(*) FROM public.deal_notes dn, unnest(dn.attachments) a WHERE a->>'path' = $1)
       )::int AS ref_count`,
      [key],
    );
    if (Number(rows[0]?.ref_count ?? 0) === 0) {
      await deleteObjectFromR2(key);
      await releaseStorageQuota(db, key);
    }
  } catch (err) {
    console.warn("[Checklist R2 Cleanup Error]", key, err);
  }
}

async function loadChecklistSummary(db: Pool, contactId: number) {
  const { rows } = await db.query<ChecklistDbRow>(
    `SELECT id, contact_id, item_key, label, completed, attachment_key, attachment_title, updated_by, updated_at
     FROM public.applicant_checklist
     WHERE contact_id = $1
     ORDER BY id ASC`,
    [contactId],
  );

  const byKey = new Map(rows.map((r) => [r.item_key, r]));
  const baseKeys = new Set(BASE_CHECKLIST_ITEMS.map((i) => i.item_key));

  const mergedBase = BASE_CHECKLIST_ITEMS.map((base) => {
    const saved = byKey.get(base.item_key);
    return {
      item_key: base.item_key,
      label: saved?.label || base.label,
      completed: Boolean(saved?.completed),
      attachment_key: saved?.attachment_key ?? null,
      attachment_title: saved?.attachment_title ?? null,
      attachment_url: buildAttachmentUrl(saved?.attachment_key ?? null),
      updated_by: saved?.updated_by ?? null,
      updated_at: saved?.updated_at ?? null,
    };
  });

  const extraItems = rows
    .filter((r) => !baseKeys.has(r.item_key))
    .map((r) => ({
      item_key: r.item_key,
      label: r.label,
      completed: Boolean(r.completed),
      attachment_key: r.attachment_key ?? null,
      attachment_title: r.attachment_title ?? null,
      attachment_url: buildAttachmentUrl(r.attachment_key ?? null),
      updated_by: r.updated_by ?? null,
      updated_at: r.updated_at ?? null,
    }));

  const items = [...mergedBase, ...extraItems];
  const totalCount = items.length;
  const completedCount = items.filter((i) => i.completed).length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    contactId,
    items,
    completedCount,
    totalCount,
    progressPercent,
  };
}

export async function handleChecklistRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/checklist")) {
    return null;
  }

  // GET /api/checklist?contactId=...
  if (apiPath === "/checklist" && req.method === "GET") {
    const contactId = Number(url.searchParams.get("contactId"));
    if (!Number.isInteger(contactId) || contactId <= 0) {
      return jsonResponse({ message: "contactId inválido." }, 400);
    }

    const canRead = await isEntityReadableBySale(
      db,
      "contacts",
      contactId,
      currentSale,
    );
    if (!canRead) {
      return jsonResponse({ message: "Contacto no encontrado." }, 404);
    }

    const summary = await loadChecklistSummary(db, contactId);
    return jsonResponse({ data: summary });
  }

  // POST /api/checklist/toggle
  if (apiPath === "/checklist/toggle" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as {
      contactId?: number | string;
      itemKey?: string;
      label?: string;
      completed?: boolean;
      attachmentKey?: string | null;
      attachmentTitle?: string | null;
      removeAttachment?: boolean;
    };

    const contactId = Number(body.contactId);
    const itemKey = body.itemKey?.trim() || "";

    if (
      !Number.isInteger(contactId) ||
      contactId <= 0 ||
      !/^[a-z0-9_]{2,64}$/.test(itemKey)
    ) {
      return jsonResponse(
        { message: "contactId e itemKey válidos son obligatorios." },
        400,
      );
    }

    const periodBlocked = await assertContactWritableBySale(
      db,
      contactId,
      currentSale,
    );
    if (periodBlocked) return periodBlocked;

    const baseItem = BASE_CHECKLIST_ITEMS.find((i) => i.item_key === itemKey);
    const { rows: existingRows } = await db.query<ChecklistDbRow>(
      `SELECT id, contact_id, item_key, label, completed, attachment_key, attachment_title, updated_by, updated_at
       FROM public.applicant_checklist
       WHERE contact_id = $1 AND item_key = $2
       LIMIT 1`,
      [contactId, itemKey],
    );
    const existing = existingRows[0];

    const label =
      body.label?.trim() || existing?.label || baseItem?.label || itemKey;
    const nextCompleted =
      body.completed !== undefined
        ? Boolean(body.completed)
        : !existing?.completed;

    let nextAttachmentKey = existing?.attachment_key ?? null;
    let nextAttachmentTitle = existing?.attachment_title ?? null;
    let replacedOldKey: string | null = null;

    if (body.removeAttachment) {
      replacedOldKey = existing?.attachment_key ?? null;
      nextAttachmentKey = null;
      nextAttachmentTitle = null;
    } else if (body.attachmentKey !== undefined) {
      const incomingKey = body.attachmentKey?.trim() || null;
      if (existing?.attachment_key && existing.attachment_key !== incomingKey) {
        replacedOldKey = existing.attachment_key;
      }
      nextAttachmentKey = incomingKey;
      nextAttachmentTitle =
        incomingKey != null
          ? body.attachmentTitle?.trim() ||
            existing?.attachment_title ||
            "Documento"
          : null;
    }

    await db.query(
      `INSERT INTO public.applicant_checklist
         (contact_id, item_key, label, completed, attachment_key, attachment_title, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (contact_id, item_key) DO UPDATE
       SET label = EXCLUDED.label,
           completed = EXCLUDED.completed,
           attachment_key = EXCLUDED.attachment_key,
           attachment_title = EXCLUDED.attachment_title,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()`,
      [
        contactId,
        itemKey,
        label,
        nextCompleted,
        nextAttachmentKey,
        nextAttachmentTitle,
        currentSale.id,
      ],
    );

    if (replacedOldKey) {
      await cleanupOrphanedChecklistAttachment(db, replacedOldKey);
    }

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "contacts",
      entityId: contactId,
      action: "checklist_updated",
      changes: {
        item_key: itemKey,
        label,
        completed: nextCompleted,
        attachment_title: nextAttachmentTitle,
      },
    });

    const summary = await loadChecklistSummary(db, contactId);
    return jsonResponse({ data: summary });
  }

  return null;
}
