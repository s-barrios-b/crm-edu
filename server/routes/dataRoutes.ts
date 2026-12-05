import type { Pool } from "@neondatabase/serverless";
import { jsonResponse, type SessionSale } from "../auth.js";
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

async function cleanupOrphanedNoteAttachments(
  db: Pool,
  attachments: unknown,
): Promise<void> {
  if (!isR2Configured() || !Array.isArray(attachments)) return;

  const candidateKeys = (attachments as Array<{ path?: string }>)
    .map((a) => (a?.path ? sanitizeStorageKey(a.path) : null))
    .filter((k): k is string => Boolean(k));

  for (const key of candidateKeys) {
    try {
      const { rows: refs } = await db.query<{ ref_count: number }>(
        `SELECT (
           (SELECT count(*) FROM public.contact_notes cn, unnest(cn.attachments) a WHERE a->>'path' = $1) +
           (SELECT count(*) FROM public.deal_notes dn, unnest(dn.attachments) a WHERE a->>'path' = $1)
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

export async function handleRpcRoute(
  req: Request,
  apiPath: string,
  db: Pool,
): Promise<Response | null> {
  if (apiPath === "/rpc/global-search" && req.method === "POST") {
    const body = (await req.json()) as {
      query?: string;
      resources?: string[] | null;
      max_results?: number;
    };
    const { rows } = await db.query(
      `SELECT * FROM public.global_search($1, $2, $3)`,
      [body.query ?? "", body.resources ?? null, body.max_results ?? 50],
    );
    return jsonResponse({ data: rows });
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
    const { rows } = await db.query<{ winner_id: number }>(
      `SELECT public.merge_contacts($1, $2) AS winner_id`,
      [body.loserId, body.winnerId],
    );
    return jsonResponse({ data: rows[0]?.winner_id });
  }

  return null;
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
    const whereSql = buildWhereClause(resource, body.filter, params);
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
    const body = (await req.json()) as { ids?: (string | number)[] };
    const ids = (body.ids ?? []).slice(0, MAX_BATCH_IDS);
    if (ids.length === 0) {
      return jsonResponse({ data: [] });
    }
    const cols = selectColumnsSql(resource);
    const { rows } = await db.query(
      `SELECT ${cols} FROM public."${resource}" WHERE "id" = ANY($1)`,
      [ids],
    );
    return jsonResponse({ data: rows });
  }

  // GET /api/data/:resource/:id (getOne)
  if (actionOrId && req.method === "GET") {
    const cols = selectColumnsSql(resource);
    const { rows } = await db.query(
      `SELECT ${cols} FROM public."${resource}" WHERE "id" = $1 LIMIT 1`,
      [actionOrId],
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

  // POST /api/data/:resource (create)
  if (!actionOrId && req.method === "POST") {
    const body = (await req.json()) as { data?: Record<string, unknown> };
    const data = { ...(body.data ?? {}) };
    if (
      RESOURCES_WITH_SALES_ID.has(resource) &&
      (data.sales_id === undefined || data.sales_id === null)
    ) {
      data.sales_id = currentSale.id;
    }
    const { text, values } = buildInsertQuery(resource, data);
    const { rows } = await db.query(text, values);
    return jsonResponse({ data: rows[0] }, 201);
  }

  // PATCH /api/data/:resource/:id (update)
  if (actionOrId && req.method === "PATCH") {
    const body = (await req.json()) as { data?: Record<string, unknown> };
    const { text, values } = buildUpdateQuery(
      resource,
      actionOrId,
      body.data ?? {},
    );
    const { rows } = await db.query(text, values);
    if (!rows[0]) {
      return jsonResponse({ message: "Record not found" }, 404);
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
    const { text, values } = buildUpdateManyQuery(
      resource,
      ids,
      body.data ?? {},
    );
    const { rows } = await db.query<{ id: string | number }>(text, values);
    return jsonResponse({ data: rows.map((r) => r.id) });
  }

  // DELETE /api/data/:resource/:id (delete)
  if (actionOrId && req.method === "DELETE") {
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
    return jsonResponse({ data: rows[0] });
  }

  // DELETE /api/data/:resource (deleteMany)
  if (!actionOrId && req.method === "DELETE") {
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
    const { rows } = await db.query<{ id: string | number }>(
      `DELETE FROM public."${resource}" WHERE "id" = ANY($1) RETURNING "id"`,
      [ids],
    );
    return jsonResponse({ data: rows.map((r) => r.id) });
  }

  return null;
}
