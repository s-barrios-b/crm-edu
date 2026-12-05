import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";

export async function handleTemplatesRoute(
  req: Request,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (!apiPath.startsWith("/email-templates")) {
    return null;
  }

  // GET /api/email-templates
  if (apiPath === "/email-templates" && req.method === "GET") {
    const { rows } = await db.query(
      `SELECT id, name, subject, body_html, created_by, is_shared, updated_at
       FROM public.email_templates
       WHERE is_shared = true OR created_by = $1
       ORDER BY is_shared DESC, updated_at DESC, id DESC`,
      [currentSale.id],
    );
    return jsonResponse({ data: rows });
  }

  // POST /api/email-templates
  if (apiPath === "/email-templates" && req.method === "POST") {
    const body = (await req.json()) as {
      name?: string;
      subject?: string;
      body_html?: string;
      is_shared?: boolean;
    };
    const name = body.name?.trim();
    const subject = body.subject?.trim();
    const bodyHtml = body.body_html?.trim();

    if (!name || !subject || !bodyHtml) {
      return jsonResponse(
        {
          message:
            "Nombre, asunto y contenido de la plantilla son obligatorios.",
        },
        400,
      );
    }

    const isShared = currentSale.administrator && Boolean(body.is_shared);
    const { rows } = await db.query(
      `INSERT INTO public.email_templates (name, subject, body_html, created_by, is_shared, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       RETURNING *`,
      [name, subject, bodyHtml, currentSale.id, isShared],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "email_templates",
      entityId: rows[0].id,
      action: "create",
      changes: { name, is_shared: isShared },
    });

    return jsonResponse({ data: rows[0] }, 201);
  }

  const idMatch = apiPath.match(/^\/email-templates\/(\d+)$/);
  if (idMatch && req.method === "PATCH") {
    const id = Number(idMatch[1]);
    const { rows: existing } = await db.query<{
      id: number;
      created_by: number | null;
      is_shared: boolean;
      name: string;
      subject: string;
      body_html: string;
    }>(`SELECT * FROM public.email_templates WHERE id = $1 LIMIT 1`, [id]);

    const tpl = existing[0];
    if (!tpl) {
      return jsonResponse({ message: "Plantilla no encontrada." }, 404);
    }
    if (
      !currentSale.administrator &&
      (tpl.is_shared || tpl.created_by !== currentSale.id)
    ) {
      return jsonResponse(
        { message: "No tienes permisos para editar esta plantilla." },
        403,
      );
    }

    const body = (await req.json()) as {
      name?: string;
      subject?: string;
      body_html?: string;
      is_shared?: boolean;
    };

    const nextName = body.name?.trim() || tpl.name;
    const nextSubject = body.subject?.trim() || tpl.subject;
    const nextBody = body.body_html?.trim() || tpl.body_html;
    const nextShared =
      currentSale.administrator && body.is_shared !== undefined
        ? Boolean(body.is_shared)
        : tpl.is_shared;

    const { rows } = await db.query(
      `UPDATE public.email_templates
       SET name = $1, subject = $2, body_html = $3, is_shared = $4, updated_at = now()
       WHERE id = $5
       RETURNING *`,
      [nextName, nextSubject, nextBody, nextShared, id],
    );

    return jsonResponse({ data: rows[0] });
  }

  if (idMatch && req.method === "DELETE") {
    const id = Number(idMatch[1]);
    const { rows: existing } = await db.query<{
      id: number;
      created_by: number | null;
      is_shared: boolean;
    }>(
      `SELECT id, created_by, is_shared FROM public.email_templates WHERE id = $1 LIMIT 1`,
      [id],
    );
    const tpl = existing[0];
    if (!tpl) {
      return jsonResponse({ message: "Plantilla no encontrada." }, 404);
    }
    if (
      !currentSale.administrator &&
      (tpl.is_shared || tpl.created_by !== currentSale.id)
    ) {
      return jsonResponse(
        {
          message:
            "Solo el administrador puede eliminar plantillas compartidas.",
        },
        403,
      );
    }

    await db.query(`DELETE FROM public.email_templates WHERE id = $1`, [id]);
    return jsonResponse({ data: { id } });
  }

  return null;
}
