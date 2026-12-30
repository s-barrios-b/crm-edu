import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";
import {
  assertContactWritableBySale,
  assertDealWritableBySale,
  assertPeriodWritableBySale,
  assertResourceWriteAllowed,
  buildPeriodVisibilityCondition,
  isEntityReadableBySale,
} from "../periodGuard.js";
import { parseJsonBody } from "../security.js";
import { normalizeDeletableEntityType } from "./deletionRequestsRoutes.js";
import {
  buildInsertQuery,
  buildOrderByClause,
  buildUpdateManyQuery,
  buildUpdateQuery,
  buildWhereClause,
  isReadableResource,
  RESOURCES_WITH_SALES_ID,
  selectColumnsSql,
  WRITABLE_RESOURCES,
} from "../queryBuilder.js";
import {
  deleteObjectFromR2,
  isR2Configured,
  releaseStorageQuota,
  sanitizeStorageKey,
} from "../storage.js";

const MAX_LIST_PER_PAGE = 500;
const MAX_BATCH_IDS = 200;

const DEAL_STAGE_LABELS: Record<string, string> = {
  interesado: "Interesado",
  contactado: "Contactado",
  inscrito: "Inscrito",
  entrevista: "Entrevista",
  admitido: "Admitido",
  matriculado: "Matriculado",
  perdido: "No Interesado",
  postulado: "Postulado",
};

function formatStageLabel(stage: string): string {
  return DEAL_STAGE_LABELS[stage] ?? stage;
}

function deriveCategoryFromProgram(program?: string | null): string | null {
  if (!program) return null;
  const norm = program
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (norm.includes("doctor")) return "doctorado";
  if (norm.includes("maestr")) return "maestria";
  return null;
}

function normalizeDealCategoryFromCustomValues(
  data: Record<string, unknown>,
): void {
  const cv =
    data.custom_values && typeof data.custom_values === "object"
      ? (data.custom_values as Record<string, unknown>)
      : null;
  const programa =
    typeof cv?.programa_negocio === "string" ? cv.programa_negocio.trim() : "";
  const derived = deriveCategoryFromProgram(programa);
  if (derived) {
    data.categories = [derived];
  }
}

async function recordDealStageMilestone(
  db: Pool,
  params: {
    salesId: number;
    dealId: number | string;
    dealName: string;
    contactIds: unknown;
    fromStage?: string | null;
    toStage: string;
    kind: "stage_change" | "new_deal";
  },
): Promise<void> {
  const { salesId, dealId, dealName, contactIds, fromStage, toStage, kind } =
    params;
  const toLabel = formatStageLabel(toStage);
  const fromLabel = fromStage ? formatStageLabel(fromStage) : null;

  const milestoneText =
    kind === "stage_change" && fromLabel
      ? `🎯 [CAMBIO DE ETAPA] ${dealName} | ${fromLabel} → ${toLabel}`
      : `🎯 [NUEVO PROCESO] ${dealName} | Etapa inicial: ${toLabel}`;

  const noteStatus =
    toStage === "matriculado"
      ? "in-contract"
      : toStage === "perdido"
        ? "cold"
        : "warm";

  const linkedContacts = Array.isArray(contactIds)
    ? contactIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    : [];

  for (const contactId of linkedContacts) {
    await db.query(
      `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
       VALUES ($1, $2, now(), $3, $4)`,
      [contactId, milestoneText, salesId, noteStatus],
    );
    await recordAuditLog(db, {
      salesId,
      entityType: "contacts",
      entityId: contactId,
      action: kind === "stage_change" ? "stage_changed" : "deal_created",
      changes: {
        deal_id: dealId,
        deal_name: dealName,
        from_stage: fromStage ?? null,
        to_stage: toStage,
      },
    });
  }

  if (kind === "stage_change") {
    await db.query(
      `INSERT INTO public.deal_notes (deal_id, text, date, sales_id)
       VALUES ($1, $2, now(), $3)`,
      [dealId, milestoneText, salesId],
    );
    await recordAuditLog(db, {
      salesId,
      entityType: "deals",
      entityId: dealId,
      action: "stage_changed",
      changes: {
        deal_name: dealName,
        from_stage: fromStage ?? null,
        to_stage: toStage,
      },
    });
  }
}

async function cleanupOrphanedNoteAttachments(
  db: Pool,
  attachments: unknown,
): Promise<void> {
  if (!isR2Configured() || !Array.isArray(attachments)) return;

  const candidateKeys = Array.from(
    new Set(
      (attachments as Array<{ path?: string }>)
        .map((a) => (a?.path ? sanitizeStorageKey(a.path) : null))
        .filter((k): k is string => Boolean(k)),
    ),
  );

  for (const key of candidateKeys) {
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
    } catch (cleanupErr) {
      console.warn("[R2 Cleanup Error]", key, cleanupErr);
    }
  }
}

export function extractNormalizedContactKeys(
  emailJsonb: unknown,
  phoneJsonb: unknown,
): { emails: string[]; phones: string[] } {
  const emails = new Set<string>();
  const phones = new Set<string>();

  if (Array.isArray(emailJsonb)) {
    for (const item of emailJsonb as Array<{ email?: string }>) {
      const normalized = item?.email?.trim().toLowerCase();
      if (normalized) emails.add(normalized);
    }
  }
  if (Array.isArray(phoneJsonb)) {
    for (const item of phoneJsonb as Array<{ number?: string }>) {
      const digits = item?.number?.replace(/\D+/g, "") ?? "";
      if (digits.length >= 7) phones.add(digits);
    }
  }
  return {
    emails: Array.from(emails),
    phones: Array.from(phones),
  };
}

export async function findDuplicateContact(
  db: Pool,
  emailJsonb: unknown,
  phoneJsonb: unknown,
): Promise<{
  id: number;
  first_name: string | null;
  last_name: string | null;
  email_jsonb: unknown;
  phone_jsonb: unknown;
} | null> {
  const { emails, phones } = extractNormalizedContactKeys(
    emailJsonb,
    phoneJsonb,
  );
  if (emails.length === 0 && phones.length === 0) return null;

  const conds: string[] = [];
  const params: unknown[] = [];

  if (emails.length > 0) {
    params.push(emails);
    conds.push(
      `EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.email_jsonb, '[]'::jsonb)) e WHERE lower(trim(coalesce(e->>'email', ''))) = ANY($${params.length}::text[]))`,
    );
  }
  if (phones.length > 0) {
    params.push(phones);
    conds.push(
      `EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.phone_jsonb, '[]'::jsonb)) p WHERE regexp_replace(coalesce(p->>'number', ''), '\\D+', '', 'g') = ANY($${params.length}::text[]))`,
    );
  }

  const { rows } = await db.query<{
    id: number;
    first_name: string | null;
    last_name: string | null;
    email_jsonb: unknown;
    phone_jsonb: unknown;
  }>(
    `SELECT c.id, c.first_name, c.last_name, c.email_jsonb, c.phone_jsonb
     FROM public.contacts c
     WHERE (${conds.join(" OR ")})
       AND NOT EXISTS (
         SELECT 1 FROM public.deletion_requests dr
         WHERE dr.entity_type = 'contacts' AND dr.entity_id = c.id AND dr.status = 'pending'
       )
     LIMIT 1`,
    params,
  );
  return rows[0] ?? null;
}

export async function handleRpcRoute(
  req: Request,
  apiPath: string,
  db: Pool,
  currentSale?: SessionSale,
): Promise<Response | null> {
  if (apiPath === "/rpc/global-search" && req.method === "POST") {
    const body =
      (await parseJsonBody<{
        query?: string;
        resources?: string[] | null;
        max_results?: number;
      }>(req)) ?? {};
    const { rows } = await db.query<{
      resource?: string;
      entity_type?: string;
      id?: number | string;
    }>(`SELECT * FROM public.global_search($1, $2, $3)`, [
      body.query ?? "",
      body.resources ?? null,
      body.max_results ?? 50,
    ]);
    if (!currentSale || currentSale.administrator) {
      return jsonResponse({ data: rows });
    }
    const filtered = (
      await Promise.all(
        rows.map(async (row) => {
          const entity = String(row.resource ?? row.entity_type ?? "");
          const id = row.id;
          if (!entity || id == null) return { row, allowed: true };
          const allowed = await isEntityReadableBySale(
            db,
            entity,
            id,
            currentSale,
          );
          return { row, allowed };
        }),
      )
    )
      .filter((item) => item.allowed)
      .map((item) => item.row);
    return jsonResponse({ data: filtered });
  }

  if (apiPath === "/rpc/reorder-deals" && req.method === "POST") {
    const body = await parseJsonBody<{
      dealId?: number | string;
      destinationStage?: string;
      destinationIndex?: number;
    }>(req);
    const dealId = Number(body?.dealId);
    const destinationStage = body?.destinationStage?.trim() || "";
    const destinationIndexRaw = Number(body?.destinationIndex ?? 0);

    if (!Number.isInteger(dealId) || dealId <= 0 || !destinationStage) {
      return jsonResponse(
        { message: "dealId y destinationStage válidos son obligatorios." },
        400,
      );
    }

    if (currentSale) {
      const blocked = await assertDealWritableBySale(db, dealId, currentSale);
      if (blocked) return blocked;
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const { rows: dealRows } = await client.query<{
        id: number;
        name: string;
        stage: string;
        contact_ids: number[] | null;
        period: string | null;
      }>(
        `SELECT id, name, stage, contact_ids, period
         FROM public.deals
         WHERE id = $1
         FOR UPDATE`,
        [dealId],
      );
      const movingDeal = dealRows[0];
      if (!movingDeal) {
        await client.query("ROLLBACK");
        return jsonResponse({ message: "Proceso no encontrado." }, 404);
      }

      if (currentSale && movingDeal.period) {
        const periodBlocked = await assertPeriodWritableBySale(
          db,
          movingDeal.period,
          currentSale,
        );
        if (periodBlocked) {
          await client.query("ROLLBACK");
          return periodBlocked;
        }
      }

      const sourceStage = movingDeal.stage;
      const targetIndex = Math.max(0, Math.floor(destinationIndexRaw));

      if (sourceStage === destinationStage) {
        const { rows: colRows } = await client.query<{ id: number }>(
          `SELECT id FROM public.deals
           WHERE stage = $1 AND archived_at IS NULL
           ORDER BY "index" ASC NULLS LAST, id ASC
           FOR UPDATE`,
          [sourceStage],
        );
        const orderedIds = colRows
          .map((r) => Number(r.id))
          .filter((id) => id !== dealId);
        orderedIds.splice(Math.min(targetIndex, orderedIds.length), 0, dealId);
        await client.query(
          `UPDATE public.deals AS d
           SET "index" = u.new_idx::smallint, updated_at = now()
           FROM unnest($1::bigint[]) WITH ORDINALITY AS u(id, new_idx)
           WHERE d.id = u.id`,
          [orderedIds],
        );
      } else {
        const [{ rows: srcRows }, { rows: dstRows }] = await Promise.all([
          client.query<{ id: number }>(
            `SELECT id FROM public.deals
             WHERE stage = $1 AND archived_at IS NULL AND id <> $2
             ORDER BY "index" ASC NULLS LAST, id ASC
             FOR UPDATE`,
            [sourceStage, dealId],
          ),
          client.query<{ id: number }>(
            `SELECT id FROM public.deals
             WHERE stage = $1 AND archived_at IS NULL AND id <> $2
             ORDER BY "index" ASC NULLS LAST, id ASC
             FOR UPDATE`,
            [destinationStage, dealId],
          ),
        ]);

        const srcIds = srcRows.map((r) => Number(r.id));
        const dstIds = dstRows.map((r) => Number(r.id));
        dstIds.splice(Math.min(targetIndex, dstIds.length), 0, dealId);

        if (srcIds.length > 0) {
          await client.query(
            `UPDATE public.deals AS d
             SET "index" = (u.new_idx - 1)::smallint, updated_at = now()
             FROM unnest($1::bigint[]) WITH ORDINALITY AS u(id, new_idx)
             WHERE d.id = u.id`,
            [srcIds],
          );
        }

        await client.query(
          `UPDATE public.deals
           SET stage = $1, updated_at = now()
           WHERE id = $2`,
          [destinationStage, dealId],
        );

        await client.query(
          `UPDATE public.deals AS d
           SET "index" = (u.new_idx - 1)::smallint, updated_at = now()
           FROM unnest($1::bigint[]) WITH ORDINALITY AS u(id, new_idx)
           WHERE d.id = u.id`,
          [dstIds],
        );
      }

      await client.query("COMMIT");

      if (sourceStage !== destinationStage && currentSale) {
        await recordDealStageMilestone(db, {
          salesId: currentSale.id,
          dealId: movingDeal.id,
          dealName: String(movingDeal.name || "Proceso"),
          contactIds: movingDeal.contact_ids,
          fromStage: sourceStage,
          toStage: destinationStage,
          kind: "stage_change",
        });
      }

      return jsonResponse({ ok: true, id: dealId, stage: destinationStage });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  if (apiPath === "/rpc/merge-contacts" && req.method === "POST") {
    const body = (await req.json()) as {
      loserId?: number;
      winnerId?: number;
    };
    if (body.loserId == null || body.winnerId == null) {
      return jsonResponse(
        { message: "loserId and winnerId are required" },
        400,
      );
    }
    if (currentSale) {
      const loserBlocked = await assertContactWritableBySale(
        db,
        body.loserId,
        currentSale,
      );
      if (loserBlocked) return loserBlocked;
      const winnerBlocked = await assertContactWritableBySale(
        db,
        body.winnerId,
        currentSale,
      );
      if (winnerBlocked) return winnerBlocked;
    }
    const { rows } = await db.query<{ winner_id: number }>(
      `SELECT public.merge_contacts($1, $2) AS winner_id`,
      [body.loserId, body.winnerId],
    );
    const winnerId = rows[0]?.winner_id;
    if (winnerId != null) {
      await recordAuditLog(db, {
        salesId: currentSale?.id ?? null,
        entityType: "contacts",
        entityId: winnerId,
        action: "merge",
        changes: { merged_from_contact_id: body.loserId },
      });
    }
    return jsonResponse({ data: winnerId });
  }

  if (apiPath === "/rpc/check-duplicate-contact" && req.method === "POST") {
    const body = (await req.json()) as {
      email_jsonb?: unknown;
      phone_jsonb?: unknown;
    };
    const duplicate = await findDuplicateContact(
      db,
      body.email_jsonb,
      body.phone_jsonb,
    );
    return jsonResponse({ data: duplicate });
  }

  return null;
}

function buildPendingDeletionExclusion(
  resource: string,
  params: unknown[],
): string | null {
  const baseEntity = normalizeDeletableEntityType(resource);
  if (!baseEntity) return null;
  params.push(baseEntity);
  return `NOT EXISTS (SELECT 1 FROM public.deletion_requests dr WHERE dr.entity_type = $${params.length} AND dr.entity_id = public."${resource}"."id" AND dr.status = 'pending')`;
}

function appendWhereCondition(
  whereSql: string,
  condition: string | null,
): string {
  if (!condition) return whereSql;
  if (!whereSql.trim()) return `WHERE ${condition}`;
  return `${whereSql} AND ${condition}`;
}

export async function handleDataRoute(
  req: Request,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/data/")) return null;

  const segments = apiPath.slice(6).split("/").filter(Boolean);
  const resource = segments[0];
  const actionOrId = segments[1];

  if (!resource || !isReadableResource(resource)) {
    return jsonResponse({ message: `Unknown resource: ${resource}` }, 404);
  }

  // POST /api/data/:resource/list (getList & getManyReference)
  if (actionOrId === "list" && req.method === "POST") {
    const body = (await req.json()) as {
      filter?: Record<string, unknown>;
      pagination?: { page?: number; perPage?: number };
      sort?: { field?: string; order?: string };
    };

    const params: unknown[] = [];
    const baseWhereSql = buildWhereClause(resource, body.filter, params);
    const exclusionSql = buildPendingDeletionExclusion(resource, params);
    const periodVisibilitySql = buildPeriodVisibilityCondition(
      resource,
      currentSale,
      params,
    );
    const whereSql = appendWhereCondition(
      appendWhereCondition(baseWhereSql, exclusionSql),
      periodVisibilitySql,
    );
    const orderSql = buildOrderByClause(resource, body.sort);
    const page = Math.max(1, Number(body.pagination?.page ?? 1));
    const perPage = Math.min(
      MAX_LIST_PER_PAGE,
      Math.max(1, Number(body.pagination?.perPage ?? 25)),
    );
    const offset = (page - 1) * perPage;

    const dataParams = [...params, perPage, offset];
    const cols = selectColumnsSql(resource);
    const [countRes, dataRes] = await Promise.all([
      db.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM public."${resource}" ${whereSql}`,
        params,
      ),
      db.query(
        `SELECT ${cols} FROM public."${resource}" ${whereSql} ${orderSql} LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams,
      ),
    ]);

    return jsonResponse({
      data: dataRes.rows,
      total: countRes.rows[0]?.total ?? 0,
    });
  }

  // POST /api/data/:resource/many (getMany)
  if (actionOrId === "many" && req.method === "POST") {
    const body =
      (await parseJsonBody<{ ids?: (string | number)[] }>(req)) ?? {};
    const ids = (body.ids ?? []).slice(0, MAX_BATCH_IDS);
    if (ids.length === 0) {
      return jsonResponse({ data: [] });
    }
    const cols = selectColumnsSql(resource);
    const params: unknown[] = [ids];
    const exclusionSql = buildPendingDeletionExclusion(resource, params);
    const periodVisibilitySql = buildPeriodVisibilityCondition(
      resource,
      currentSale,
      params,
    );
    const whereSql = appendWhereCondition(
      appendWhereCondition(`WHERE "id" = ANY($1)`, exclusionSql),
      periodVisibilitySql,
    );
    const { rows } = await db.query(
      `SELECT ${cols} FROM public."${resource}" ${whereSql}`,
      params,
    );
    return jsonResponse({ data: rows });
  }

  // GET /api/data/:resource/:id (getOne)
  if (actionOrId && req.method === "GET") {
    const cols = selectColumnsSql(resource);
    const params: unknown[] = [actionOrId];
    const exclusionSql = buildPendingDeletionExclusion(resource, params);
    const periodVisibilitySql = buildPeriodVisibilityCondition(
      resource,
      currentSale,
      params,
    );
    const whereSql = appendWhereCondition(
      appendWhereCondition(`WHERE "id" = $1`, exclusionSql),
      periodVisibilitySql,
    );
    const { rows } = await db.query(
      `SELECT ${cols} FROM public."${resource}" ${whereSql} LIMIT 1`,
      params,
    );
    if (!rows[0]) {
      return jsonResponse({ message: "Record not found" }, 404);
    }
    return jsonResponse({ data: rows[0] });
  }

  if (!WRITABLE_RESOURCES.has(resource)) {
    return jsonResponse(
      { message: `Resource "${resource}" is read-only` },
      405,
    );
  }

  if (resource === "configuration" && !currentSale.administrator) {
    return jsonResponse(
      {
        message:
          "Solo el administrador puede modificar la configuración global.",
      },
      403,
    );
  }

  // POST /api/data/:resource (create)
  if (!actionOrId && req.method === "POST") {
    const body = (await req.json()) as { data?: Record<string, unknown> };
    const data = { ...(body.data ?? {}) };
    const forceCreate = data.__force === true;
    delete data.__force;

    const periodBlocked = await assertResourceWriteAllowed(
      db,
      resource,
      "create",
      null,
      data,
      currentSale,
    );
    if (periodBlocked) return periodBlocked;

    if (resource === "contacts" && !forceCreate) {
      const duplicate = await findDuplicateContact(
        db,
        data.email_jsonb,
        data.phone_jsonb,
      );
      if (duplicate) {
        return jsonResponse(
          {
            code: "duplicate_contact",
            message: `Ya existe un contacto registrado (${[duplicate.first_name, duplicate.last_name].filter(Boolean).join(" ") || `#${duplicate.id}`}) con este correo o teléfono.`,
            duplicate,
          },
          409,
        );
      }
    }

    if (
      RESOURCES_WITH_SALES_ID.has(resource) &&
      (data.sales_id === undefined || data.sales_id === null)
    ) {
      data.sales_id = currentSale.id;
    }
    if (resource === "deals") {
      normalizeDealCategoryFromCustomValues(data);
    }
    const { text, values } = buildInsertQuery(resource, data);
    const { rows } = await db.query(text, values);
    if (rows[0]?.id != null) {
      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType: resource,
        entityId: rows[0].id,
        action: "create",
        changes: { fields: Object.keys(data) },
      });
      if (
        resource === "deals" &&
        typeof rows[0].stage === "string" &&
        rows[0].stage
      ) {
        await recordDealStageMilestone(db, {
          salesId: currentSale.id,
          dealId: rows[0].id,
          dealName: String(rows[0].name || "Proceso"),
          contactIds: rows[0].contact_ids,
          toStage: rows[0].stage,
          kind: "new_deal",
        });
      }
    }
    return jsonResponse({ data: rows[0] }, 201);
  }

  // PATCH /api/data/:resource/:id (update)
  if (actionOrId && req.method === "PATCH") {
    const body = (await req.json()) as { data?: Record<string, unknown> };
    const patchData = { ...(body.data ?? {}) };

    const periodBlocked = await assertResourceWriteAllowed(
      db,
      resource,
      "update",
      actionOrId,
      patchData,
      currentSale,
    );
    if (periodBlocked) return periodBlocked;

    if (resource === "deals") {
      patchData.updated_at = new Date().toISOString();
      normalizeDealCategoryFromCustomValues(patchData);
    }

    let previousDeal: {
      id: number;
      name: string;
      stage: string;
      contact_ids: number[] | null;
    } | null = null;
    if (resource === "deals" && typeof patchData.stage === "string") {
      const { rows: prevRows } = await db.query<{
        id: number;
        name: string;
        stage: string;
        contact_ids: number[] | null;
      }>(
        `SELECT id, name, stage, contact_ids FROM public.deals WHERE id = $1 LIMIT 1`,
        [actionOrId],
      );
      previousDeal = prevRows[0] ?? null;
    }

    const { text, values } = buildUpdateQuery(resource, actionOrId, patchData);
    const { rows } = await db.query(text, values);
    if (!rows[0]) {
      return jsonResponse({ message: "Record not found" }, 404);
    }
    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: resource,
      entityId: actionOrId,
      action: "update",
      changes: { fields: Object.keys(patchData) },
    });

    // Keep linked single-contact deals synchronized when contact's program changes
    if (resource === "contacts") {
      const contactCv =
        rows[0].custom_values && typeof rows[0].custom_values === "object"
          ? (rows[0].custom_values as Record<string, unknown>)
          : null;
      const programa =
        typeof contactCv?.programa_posgrado === "string"
          ? contactCv.programa_posgrado.trim()
          : "";
      const derivedCategory = deriveCategoryFromProgram(programa);
      if (programa && derivedCategory) {
        await db.query(
          `UPDATE public.deals
           SET custom_values = jsonb_set(
                 coalesce(custom_values, '{}'::jsonb),
                 '{programa_negocio}',
                 to_jsonb($1::text),
                 true
               ),
               categories = ARRAY[$2::text],
               updated_at = now()
           WHERE contact_ids IS NOT NULL
             AND array_length(contact_ids, 1) = 1
             AND contact_ids[1] = $3::bigint
             AND archived_at IS NULL`,
          [programa, derivedCategory, actionOrId],
        );
      }
    }

    if (
      resource === "deals" &&
      previousDeal &&
      typeof rows[0].stage === "string" &&
      previousDeal.stage !== rows[0].stage
    ) {
      const resolvedContactIds =
        Array.isArray(rows[0].contact_ids) && rows[0].contact_ids.length > 0
          ? rows[0].contact_ids
          : previousDeal.contact_ids;
      await recordDealStageMilestone(db, {
        salesId: currentSale.id,
        dealId: rows[0].id,
        dealName: String(rows[0].name || previousDeal.name || "Proceso"),
        contactIds: resolvedContactIds,
        fromStage: previousDeal.stage,
        toStage: rows[0].stage,
        kind: "stage_change",
      });
    }

    return jsonResponse({ data: rows[0] });
  }

  // PATCH /api/data/:resource (updateMany)
  if (!actionOrId && req.method === "PATCH") {
    const body = (await req.json()) as {
      ids?: (string | number)[];
      data?: Record<string, unknown>;
    };
    const ids = body.ids ?? [];
    if (ids.length === 0) {
      return jsonResponse({ data: [] });
    }
    if (ids.length > MAX_BATCH_IDS) {
      return jsonResponse(
        { message: `Máximo ${MAX_BATCH_IDS} registros por operación masiva.` },
        400,
      );
    }
    const periodBlocked = await assertResourceWriteAllowed(
      db,
      resource,
      "updateMany",
      null,
      body.data ?? {},
      currentSale,
      ids,
    );
    if (periodBlocked) return periodBlocked;
    const { text, values } = buildUpdateManyQuery(
      resource,
      ids,
      body.data ?? {},
    );
    const { rows } = await db.query<{ id: string | number }>(text, values);
    const fields = Object.keys(body.data ?? {});
    for (const r of rows) {
      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType: resource,
        entityId: r.id,
        action: "update",
        changes: { fields, bulk: true },
      });
    }
    return jsonResponse({ data: rows.map((r) => r.id) });
  }

  // DELETE /api/data/:resource/:id (delete — Admin only)
  if (actionOrId && req.method === "DELETE") {
    if (!currentSale.administrator) {
      return jsonResponse(
        {
          message:
            "Solo el administrador puede eliminar registros. Envía una solicitud de eliminación.",
        },
        403,
      );
    }
    const cols = selectColumnsSql(resource);
    const { rows } = await db.query(
      `DELETE FROM public."${resource}" WHERE "id" = $1 RETURNING ${cols}`,
      [actionOrId],
    );
    if (!rows[0]) {
      return jsonResponse({ message: "Record not found" }, 404);
    }
    if (resource === "contact_notes" || resource === "deal_notes") {
      await cleanupOrphanedNoteAttachments(db, rows[0].attachments);
    }
    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: resource,
      entityId: actionOrId,
      action: "delete",
      changes: {},
    });
    return jsonResponse({ data: rows[0] });
  }

  // DELETE /api/data/:resource (deleteMany — Admin only)
  if (!actionOrId && req.method === "DELETE") {
    if (!currentSale.administrator) {
      return jsonResponse(
        {
          message:
            "Solo el administrador puede eliminar registros. Envía una solicitud de eliminación.",
        },
        403,
      );
    }
    const body = (await req.json()) as { ids?: (string | number)[] };
    const ids = body.ids ?? [];
    if (ids.length === 0) {
      return jsonResponse({ data: [] });
    }
    if (ids.length > MAX_BATCH_IDS) {
      return jsonResponse(
        { message: `Máximo ${MAX_BATCH_IDS} registros por operación masiva.` },
        400,
      );
    }
    const candidateAttachments: Array<{ path?: string }> = [];
    if (isR2Configured() && resource === "contacts") {
      const [noteAttRes, checklistRes] = await Promise.all([
        db.query<{ attachments: unknown }>(
          `SELECT attachments FROM public.contact_notes WHERE contact_id = ANY($1) AND attachments IS NOT NULL`,
          [ids],
        ),
        db.query<{ attachment_key: string | null }>(
          `SELECT attachment_key FROM public.applicant_checklist WHERE contact_id = ANY($1) AND attachment_key IS NOT NULL`,
          [ids],
        ),
      ]);
      for (const r of noteAttRes.rows) {
        if (Array.isArray(r.attachments)) {
          candidateAttachments.push(
            ...(r.attachments as Array<{ path?: string }>),
          );
        }
      }
      for (const r of checklistRes.rows) {
        if (r.attachment_key) {
          candidateAttachments.push({ path: r.attachment_key });
        }
      }
    } else if (isR2Configured() && resource === "deals") {
      const noteAttRes = await db.query<{ attachments: unknown }>(
        `SELECT attachments FROM public.deal_notes WHERE deal_id = ANY($1) AND attachments IS NOT NULL`,
        [ids],
      );
      for (const r of noteAttRes.rows) {
        if (Array.isArray(r.attachments)) {
          candidateAttachments.push(
            ...(r.attachments as Array<{ path?: string }>),
          );
        }
      }
    }

    const returningCols =
      resource === "contact_notes" || resource === "deal_notes"
        ? `"id", "attachments"`
        : `"id"`;
    const { rows } = await db.query<{
      id: string | number;
      attachments?: unknown;
    }>(
      `DELETE FROM public."${resource}" WHERE "id" = ANY($1) RETURNING ${returningCols}`,
      [ids],
    );
    if (resource === "contact_notes" || resource === "deal_notes") {
      for (const r of rows) {
        if (Array.isArray(r.attachments)) {
          candidateAttachments.push(
            ...(r.attachments as Array<{ path?: string }>),
          );
        }
      }
    }
    if (candidateAttachments.length > 0) {
      await cleanupOrphanedNoteAttachments(db, candidateAttachments);
    }
    for (const r of rows) {
      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType: resource,
        entityId: r.id,
        action: "delete",
        changes: { bulk: true },
      });
    }
    return jsonResponse({ data: rows.map((r) => r.id) });
  }

  return null;
}
