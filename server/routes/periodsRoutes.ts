import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";

export interface PeriodRow {
  id: number;
  code: string;
  name: string;
  status: "open" | "closed";
  is_default: boolean;
  allow_gestor_view_when_closed: boolean;
  allowed_sales_ids: number[];
  closed_at: string | null;
  closed_by: number | null;
  created_by: number | null;
  created_at: string;
  nb_deals?: number;
}

export async function handlePeriodsRoute(
  req: Request,
  _url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/periods")) {
    return null;
  }

  // GET /api/periods
  if (apiPath === "/periods" && req.method === "GET") {
    const { rows } = await db.query<PeriodRow>(
      `SELECT
         p.*,
         (SELECT count(*)::int FROM public.deals d WHERE d.period = p.code AND d.archived_at IS NULL) AS nb_deals
       FROM public.periods p
       ORDER BY p.is_default DESC, p.code DESC`,
    );

    const visible = currentSale.administrator
      ? rows
      : rows.filter((p) => {
          const isAllowedUser =
            !Array.isArray(p.allowed_sales_ids) ||
            p.allowed_sales_ids.length === 0 ||
            p.allowed_sales_ids.includes(Number(currentSale.id));
          if (!isAllowedUser) return false;
          if (p.status === "closed" && !p.allow_gestor_view_when_closed) {
            return false;
          }
          return true;
        });

    return jsonResponse({ data: visible });
  }

  if (!currentSale.administrator) {
    return jsonResponse(
      { message: "Solo el administrador puede gestionar los periodos." },
      403,
    );
  }

  // POST /api/periods
  if (apiPath === "/periods" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as {
      code?: string;
      name?: string;
      is_default?: boolean;
      allow_gestor_view_when_closed?: boolean;
      allowed_sales_ids?: number[];
    };

    const code = body.code?.trim();
    const name = body.name?.trim() || (code ? `Periodo ${code}` : "");
    if (!code) {
      return jsonResponse(
        { message: "El código del periodo es obligatorio (ej. 2027-1)." },
        400,
      );
    }

    const allowedIds = Array.isArray(body.allowed_sales_ids)
      ? body.allowed_sales_ids.map(Number).filter((n) => Number.isInteger(n))
      : [];

    const client = await db.connect();
    let created: PeriodRow;
    try {
      await client.query("BEGIN");
      if (body.is_default) {
        await client.query(`UPDATE public.periods SET is_default = false`);
      }
      const { rows } = await client.query<PeriodRow>(
        `INSERT INTO public.periods
           (code, name, status, is_default, allow_gestor_view_when_closed, allowed_sales_ids, created_by)
         VALUES ($1, $2, 'open', $3, $4, $5::bigint[], $6)
         RETURNING *`,
        [
          code,
          name,
          Boolean(body.is_default),
          Boolean(body.allow_gestor_view_when_closed),
          allowedIds,
          currentSale.id,
        ],
      );
      created = rows[0];
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "periods",
      entityId: created.id,
      action: "create",
      changes: { code, name },
    });

    return jsonResponse({ data: created }, 201);
  }

  const idMatch = apiPath.match(/^\/periods\/(\d+)$/);
  if (idMatch && req.method === "PATCH") {
    const id = Number(idMatch[1]);
    const { rows: existing } = await db.query<PeriodRow>(
      `SELECT * FROM public.periods WHERE id = $1 LIMIT 1`,
      [id],
    );
    const current = existing[0];
    if (!current) {
      return jsonResponse({ message: "Periodo no encontrado." }, 404);
    }

    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      status?: "open" | "closed";
      is_default?: boolean;
      allow_gestor_view_when_closed?: boolean;
      allowed_sales_ids?: number[];
    };

    const nextName = body.name?.trim() || current.name;
    const nextStatus =
      body.status === "open" || body.status === "closed"
        ? body.status
        : current.status;
    const nextDefault =
      body.is_default !== undefined
        ? Boolean(body.is_default)
        : current.is_default;
    const nextAllowView =
      body.allow_gestor_view_when_closed !== undefined
        ? Boolean(body.allow_gestor_view_when_closed)
        : current.allow_gestor_view_when_closed;
    const nextAllowedIds = Array.isArray(body.allowed_sales_ids)
      ? body.allowed_sales_ids.map(Number).filter((n) => Number.isInteger(n))
      : current.allowed_sales_ids;

    const closedAt =
      nextStatus === "closed" && current.status !== "closed"
        ? new Date().toISOString()
        : nextStatus === "open"
          ? null
          : current.closed_at;
    const closedBy =
      nextStatus === "closed" && current.status !== "closed"
        ? currentSale.id
        : nextStatus === "open"
          ? null
          : current.closed_by;

    const client = await db.connect();
    let updated: PeriodRow;
    try {
      await client.query("BEGIN");
      if (body.is_default) {
        await client.query(
          `UPDATE public.periods SET is_default = false WHERE id <> $1`,
          [id],
        );
      }
      const { rows } = await client.query<PeriodRow>(
        `UPDATE public.periods
         SET name = $1,
             status = $2,
             is_default = $3,
             allow_gestor_view_when_closed = $4,
             allowed_sales_ids = $5::bigint[],
             closed_at = $6,
             closed_by = $7
         WHERE id = $8
         RETURNING *`,
        [
          nextName,
          nextStatus,
          nextDefault,
          nextAllowView,
          nextAllowedIds,
          closedAt,
          closedBy,
          id,
        ],
      );
      updated = rows[0];
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "periods",
      entityId: id,
      action: "update",
      changes: {
        code: current.code,
        status: nextStatus,
        is_default: nextDefault,
        allow_gestor_view_when_closed: nextAllowView,
      },
    });

    return jsonResponse({ data: updated });
  }

  if (idMatch && req.method === "DELETE") {
    const id = Number(idMatch[1]);
    const { rows: existing } = await db.query<PeriodRow>(
      `SELECT * FROM public.periods WHERE id = $1 LIMIT 1`,
      [id],
    );
    const current = existing[0];
    if (!current) {
      return jsonResponse({ message: "Periodo no encontrado." }, 404);
    }

    const { rows: dealsCount } = await db.query<{ cnt: number }>(
      `SELECT count(*)::int AS cnt FROM public.deals WHERE period = $1`,
      [current.code],
    );
    if ((dealsCount[0]?.cnt ?? 0) > 0) {
      return jsonResponse(
        {
          message:
            "No puedes eliminar un periodo que ya tiene procesos asociados. Puedes cerrarlo en su lugar.",
        },
        400,
      );
    }

    await db.query(`DELETE FROM public.periods WHERE id = $1`, [id]);

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "periods",
      entityId: id,
      action: "delete",
      changes: { code: current.code },
    });

    return jsonResponse({ data: { id } });
  }

  return null;
}
