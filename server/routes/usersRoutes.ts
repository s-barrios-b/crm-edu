import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "@neondatabase/serverless";
import { hashPasswordAsync, jsonResponse, type SessionSale } from "../auth.js";
import { isEmailConfigured, sendEmail } from "../mailer.js";
import { getCanonicalBaseUrl, parseJsonBody } from "../security.js";

export async function handleUsersRoute(
  req: Request,
  _url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (apiPath === "/users" && req.method === "POST") {
    if (!currentSale.administrator) {
      return jsonResponse({ message: "Not Authorized" }, 403);
    }
    const body = await parseJsonBody<{
      email?: string;
      password?: string;
      first_name?: string;
      last_name?: string;
      administrator?: boolean;
      disabled?: boolean;
    }>(req);
    if (!body) {
      return jsonResponse({ message: "Cuerpo JSON inválido." }, 400);
    }
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();
    if (!email || !body.first_name || !body.last_name) {
      return jsonResponse(
        { message: "Correo, nombre y apellido son obligatorios." },
        400,
      );
    }
    if (!password || password.length < 6) {
      return jsonResponse(
        {
          message:
            "La contraseña es obligatoria y debe tener al menos 6 caracteres.",
        },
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

    const passwordHash = await hashPasswordAsync(password);
    const client = await db.connect();
    let createdSale: unknown;
    try {
      await client.query("BEGIN");
      const { rows: userRows } = await client.query<{ id: string }>(
        `INSERT INTO public.auth_users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id`,
        [email, passwordHash],
      );

      const { rows: saleRows } = await client.query(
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
      createdSale = saleRows[0];
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    return jsonResponse({ data: createdSale }, 201);
  }

  if (apiPath === "/users" && req.method === "PATCH") {
    const body = await parseJsonBody<{
      sales_id?: number;
      email?: string;
      password?: string;
      secondary_emails?: string[];
      first_name?: string;
      last_name?: string;
      administrator?: boolean;
      disabled?: boolean;
      avatar?: unknown;
    }>(req);
    if (!body) {
      return jsonResponse({ message: "Cuerpo JSON inválido." }, 400);
    }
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
      ? body.secondary_emails.map((e) => e.trim().toLowerCase()).filter(Boolean)
      : target.secondary_emails;

    for (const candidate of [nextEmail, ...nextSecondary]) {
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

    if (currentSale.administrator && body.password?.trim()) {
      const nextPassword = body.password.trim();
      if (nextPassword.length < 6) {
        return jsonResponse(
          { message: "La contraseña debe tener al menos 6 caracteres." },
          400,
        );
      }
      await db.query(
        `UPDATE public.auth_users SET password_hash = $1, updated_at = now() WHERE id = $2`,
        [await hashPasswordAsync(nextPassword), target.user_id],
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
    const body = await parseJsonBody<{ sales_id?: number }>(req);
    if (!body) {
      return jsonResponse({ message: "Cuerpo JSON inválido." }, 400);
    }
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

    const resetUrl = `${getCanonicalBaseUrl(req)}/#/set-password?token=${rawToken}`;

    if (isEmailConfigured()) {
      await sendEmail({
        to: rows[0].email,
        subject: "Restablecer contraseña - CRM Edu",
        html: `<p>Haz clic en el siguiente enlace para definir tu contraseña:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
      }).catch((err) => console.error("Password reset email error:", err));
    } else if (process.env.NODE_ENV !== "production") {
      console.warn(
        `[Auth] Password reset link for ${rows[0].email}: ${resetUrl}`,
      );
    }

    return jsonResponse({ data: true });
  }

  return null;
}
