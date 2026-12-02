import { createHash, randomBytes } from "node:crypto";
import { put } from "@vercel/blob";
import {
  getSessionSale,
  handleAuthRoute,
  hashPassword,
  jsonResponse,
} from "./auth.ts";
import { getDb } from "./db.ts";
import { handleCalRoute, handleEmailRoute } from "./integrations.ts";
import { isEmailConfigured, sendEmail } from "./mailer.ts";
import {
  buildInsertQuery,
  buildOrderByClause,
  buildUpdateQuery,
  buildWhereClause,
  isReadableResource,
  RESOURCES_WITH_SALES_ID,
  selectColumnsSql,
  WRITABLE_RESOURCES,
} from "./queryBuilder.ts";

export async function handleApiRequest(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const pathname = url.pathname;

    // Normalize path after /api
    const apiPath = pathname.startsWith("/api")
      ? pathname.slice(4) || "/"
      : pathname;

    // 1. Public init-state endpoint
    if (apiPath === "/init-state" && req.method === "GET") {
      const db = getDb();
      const { rows } = await db.query<{ is_initialized: number }>(
        "SELECT is_initialized FROM public.init_state LIMIT 1",
      );
      return jsonResponse({
        isInitialized: (rows[0]?.is_initialized ?? 0) > 0,
      });
    }

    // 2. Auth endpoints
    if (apiPath.startsWith("/auth")) {
      const subpath = apiPath.slice(5) || "/";
      return await handleAuthRoute(req, subpath);
    }

    // 3. All remaining API routes require an authenticated active sale session
    const currentSale = await getSessionSale(req);
    if (!currentSale) {
      return jsonResponse({ message: "Unauthorized" }, 401);
    }

    const db = getDb();

    // 4. Cal.com & Resend integration endpoints
    if (apiPath.startsWith("/cal")) {
      const subpath = apiPath.slice(4) || "/";
      return await handleCalRoute(req, subpath, currentSale);
    }

    if (apiPath.startsWith("/email")) {
      const subpath = apiPath.slice(6) || "/";
      return await handleEmailRoute(req, subpath, currentSale);
    }

    // 5. File upload endpoint (Vercel Blob or Base64 fallback)
    if (apiPath === "/upload" && req.method === "POST") {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return jsonResponse({ message: "Missing file field" }, 400);
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `attachments/${Date.now()}-${randomBytes(4).toString("hex")}-${safeName}`;

      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const blob = await put(filePath, file, {
          access: "public",
          contentType: file.type || "application/octet-stream",
        });
        return jsonResponse({
          path: filePath,
          src: blob.url,
          type: file.type,
          title: file.name,
        });
      }

      // Fallback: Data URI (zero external storage required)
      const arrayBuffer = await file.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString("base64");
      const mimeType = file.type || "application/octet-stream";
      return jsonResponse({
        path: filePath,
        src: `data:${mimeType};base64,${base64}`,
        type: mimeType,
        title: file.name,
      });
    }

    // 5. RPC endpoints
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

    // 6. Users / Sales management endpoints (replaces Supabase Edge Functions)
    if (apiPath === "/users" && req.method === "POST") {
      if (!currentSale.administrator) {
        return jsonResponse({ message: "Not Authorized" }, 403);
      }
      const body = (await req.json()) as {
        email?: string;
        password?: string;
        first_name?: string;
        last_name?: string;
        administrator?: boolean;
        disabled?: boolean;
      };
      const email = body.email?.trim().toLowerCase();
      if (!email || !body.first_name || !body.last_name) {
        return jsonResponse(
          { message: "email, first_name and last_name are required" },
          400,
        );
      }

      const { rows: dup } = await db.query<{ id: number }>(
        `SELECT id FROM public.sales
         WHERE email = $1 OR secondary_emails @> $2::jsonb
         LIMIT 1`,
        [email, JSON.stringify([email])],
      );
      if (dup.length > 0) {
        return jsonResponse(
          {
            code: "email_already_used",
            email,
            message: "This email is already in use",
          },
          409,
        );
      }

      const passwordHash = body.password
        ? hashPassword(body.password)
        : hashPassword(randomBytes(24).toString("hex"));

      const { rows: userRows } = await db.query<{ id: string }>(
        `INSERT INTO public.auth_users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id`,
        [email, passwordHash],
      );

      const { rows: saleRows } = await db.query(
        `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, first_name, last_name, email, administrator, user_id, avatar, disabled, secondary_emails`,
        [
          body.first_name.trim(),
          body.last_name.trim(),
          email,
          userRows[0].id,
          Boolean(body.administrator),
          Boolean(body.disabled),
        ],
      );

      return jsonResponse({ data: saleRows[0] }, 201);
    }

    if (apiPath === "/users" && req.method === "PATCH") {
      const body = (await req.json()) as {
        sales_id?: number;
        email?: string;
        secondary_emails?: string[];
        first_name?: string;
        last_name?: string;
        administrator?: boolean;
        disabled?: boolean;
        avatar?: unknown;
      };
      const targetSalesId = Number(body.sales_id);
      if (!targetSalesId) {
        return jsonResponse({ message: "sales_id is required" }, 400);
      }
      if (!currentSale.administrator && currentSale.id !== targetSalesId) {
        return jsonResponse({ message: "Not Authorized" }, 403);
      }

      const { rows: targetRows } = await db.query<{
        id: number;
        user_id: string;
        email: string;
        first_name: string;
        last_name: string;
        administrator: boolean;
        disabled: boolean;
        avatar: unknown;
        secondary_emails: string[];
      }>(`SELECT * FROM public.sales WHERE id = $1 LIMIT 1`, [targetSalesId]);
      const target = targetRows[0];
      if (!target) {
        return jsonResponse({ message: "User not found" }, 404);
      }

      const nextEmail = body.email
        ? body.email.trim().toLowerCase()
        : target.email;
      const nextSecondary = Array.isArray(body.secondary_emails)
        ? body.secondary_emails
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        : target.secondary_emails;

      // Check duplicates against other sales
      const emailsToCheck = [nextEmail, ...nextSecondary];
      for (const candidate of emailsToCheck) {
        const { rows: dup } = await db.query<{ id: number }>(
          `SELECT id FROM public.sales
           WHERE id <> $1 AND (email = $2 OR secondary_emails @> $3::jsonb)
           LIMIT 1`,
          [targetSalesId, candidate, JSON.stringify([candidate])],
        );
        if (dup.length > 0) {
          return jsonResponse(
            {
              code: "email_already_used",
              email: candidate,
              message: "This email is already in use",
            },
            409,
          );
        }
      }

      if (nextEmail !== target.email) {
        await db.query(
          `UPDATE public.auth_users SET email = $1, updated_at = now() WHERE id = $2`,
          [nextEmail, target.user_id],
        );
      }

      const nextAdmin =
        currentSale.administrator && body.administrator !== undefined
          ? Boolean(body.administrator)
          : target.administrator;
      const nextDisabled =
        currentSale.administrator && body.disabled !== undefined
          ? Boolean(body.disabled)
          : target.disabled;

      const { rows: updated } = await db.query(
        `UPDATE public.sales
         SET first_name = $1,
             last_name = $2,
             email = $3,
             secondary_emails = $4::jsonb,
             avatar = $5::jsonb,
             administrator = $6,
             disabled = $7
         WHERE id = $8
         RETURNING id, first_name, last_name, email, administrator, user_id, avatar, disabled, secondary_emails`,
        [
          body.first_name ?? target.first_name,
          body.last_name ?? target.last_name,
          nextEmail,
          JSON.stringify(nextSecondary),
          body.avatar !== undefined
            ? JSON.stringify(body.avatar)
            : target.avatar
              ? JSON.stringify(target.avatar)
              : null,
          nextAdmin,
          nextDisabled,
          targetSalesId,
        ],
      );

      return jsonResponse({ data: updated[0] });
    }

    if (apiPath === "/users/password" && req.method === "PATCH") {
      const body = (await req.json()) as { sales_id?: number };
      const targetSalesId = Number(body.sales_id);
      if (!currentSale.administrator && currentSale.id !== targetSalesId) {
        return jsonResponse({ message: "Not Authorized" }, 403);
      }
      const { rows } = await db.query<{ user_id: string; email: string }>(
        `SELECT user_id, email FROM public.sales WHERE id = $1 LIMIT 1`,
        [targetSalesId],
      );
      if (!rows[0]) {
        return jsonResponse({ message: "User not found" }, 404);
      }

      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      await db.query(
        `UPDATE public.auth_users
         SET reset_token_hash = $1, reset_expires_at = $2, updated_at = now()
         WHERE id = $3`,
        [tokenHash, expiresAt, rows[0].user_id],
      );

      const proto =
        req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
      const host =
        req.headers.get("x-forwarded-host") ||
        req.headers.get("host") ||
        url.host;
      const resetUrl = `${proto}://${host}/#/set-password?token=${rawToken}`;

      if (isEmailConfigured()) {
        await sendEmail({
          to: rows[0].email,
          subject: "Restablecer contraseña - Atomic CRM",
          html: `<p>Haz clic en el siguiente enlace para definir tu contraseña:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        }).catch((err) => console.error("Password reset email error:", err));
      } else {
        console.warn(
          `[Auth] Password reset link for ${rows[0].email}: ${resetUrl}`,
        );
      }

      return jsonResponse({ data: true });
    }

    // 7. Generic CRUD Data endpoints: /api/data/:resource...
    if (apiPath.startsWith("/data/")) {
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
          1000,
          Math.max(1, Number(body.pagination?.perPage ?? 25)),
        );
        const offset = (page - 1) * perPage;

        const countRes = await db.query<{ total: number }>(
          `SELECT count(*)::int AS total FROM public."${resource}" ${whereSql}`,
          params,
        );

        const dataParams = [...params, perPage, offset];
        const cols = selectColumnsSql(resource);
        const dataRes = await db.query(
          `SELECT ${cols} FROM public."${resource}" ${whereSql} ${orderSql} LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
          dataParams,
        );

        return jsonResponse({
          data: dataRes.rows,
          total: countRes.rows[0]?.total ?? 0,
        });
      }

      // POST /api/data/:resource/many (getMany)
      if (actionOrId === "many" && req.method === "POST") {
        const body = (await req.json()) as { ids?: (string | number)[] };
        const ids = body.ids ?? [];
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

      // Write operations require writable table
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
        const updatedIds: (string | number)[] = [];
        for (const id of ids) {
          const { text, values } = buildUpdateQuery(
            resource,
            id,
            body.data ?? {},
          );
          const { rows } = await db.query(text, values);
          if (rows[0]) updatedIds.push(rows[0].id);
        }
        return jsonResponse({ data: updatedIds });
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
        return jsonResponse({ data: rows[0] });
      }

      // DELETE /api/data/:resource (deleteMany)
      if (!actionOrId && req.method === "DELETE") {
        const body = (await req.json()) as { ids?: (string | number)[] };
        const ids = body.ids ?? [];
        if (ids.length === 0) {
          return jsonResponse({ data: [] });
        }
        const { rows } = await db.query<{ id: string | number }>(
          `DELETE FROM public."${resource}" WHERE "id" = ANY($1) RETURNING "id"`,
          [ids],
        );
        return jsonResponse({ data: rows.map((r) => r.id) });
      }
    }

    return jsonResponse({ message: "API route not found" }, 404);
  } catch (error) {
    console.error("[API Error]", error);
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return jsonResponse({ message }, 500);
  }
}
