import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";

export async function handleSavedViewsRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/saved-views")) {
    return null;
  }

  // GET /api/saved-views?entityType=reports
  if (apiPath === "/saved-views" && req.method === "GET") {
    const entityType = url.searchParams.get("entityType")?.trim() || "reports";
    const { rows } = await db.query(
      `SELECT id, name, entity_type, filters_json, created_by, is_shared, created_at
       FROM public.saved_views
       WHERE entity_type = $1
         AND (is_shared = true OR created_by = $2)
       ORDER BY is_shared DESC, created_at DESC, id DESC`,
      [entityType, currentSale.id],
    );
    return jsonResponse({ data: rows });
  }

  // POST /api/saved-views
  if (apiPath === "/saved-views" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      entity_type?: string;
      filters_json?: Record<string, unknown>;
      is_shared?: boolean;
    };

    const name = body.name?.trim();
    const entityType = body.entity_type?.trim() || "reports";
    const filtersJson =
      body.filters_json && typeof body.filters_json === "object"
        ? body.filters_json
        : {};

    if (!name) {
      return jsonResponse(
        { message: "El nombre de la vista guardada es obligatorio." },
        400,
      );
    }

    const isShared = currentSale.administrator && Boolean(body.is_shared);
    const { rows } = await db.query(
      `INSERT INTO public.saved_views (name, entity_type, filters_json, created_by, is_shared)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       RETURNING *`,
      [name, entityType, JSON.stringify(filtersJson), currentSale.id, isShared],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "saved_views",
      entityId: rows[0].id,
      action: "create",
      changes: { name, entity_type: entityType, is_shared: isShared },
    });

    return jsonResponse({ data: rows[0] }, 201);
  }

  const idMatch = apiPath.match(/^\/saved-views\/(\d+)$/);
  if (idMatch && req.method === "DELETE") {
    const id = Number(idMatch[1]);
    const { rows: existing } = await db.query<{
      id: number;
      created_by: number | null;
      is_shared: boolean;
      name: string;
    }>(
      `SELECT id, created_by, is_shared, name FROM public.saved_views WHERE id = $1 LIMIT 1`,
      [id],
    );

    const view = existing[0];
    if (!view) {
      return jsonResponse({ message: "Vista guardada no encontrada." }, 404);
    }

    if (
      !currentSale.administrator &&
      (view.is_shared || view.created_by !== currentSale.id)
    ) {
      return jsonResponse(
        {
          message: "No tienes permisos para eliminar esta vista guardada.",
        },
        403,
      );
    }

    await db.query(`DELETE FROM public.saved_views WHERE id = $1`, [id]);

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "saved_views",
      entityId: id,
      action: "delete",
      changes: { name: view.name },
    });

    return jsonResponse({ data: { id } });
  }

  return null;
}
