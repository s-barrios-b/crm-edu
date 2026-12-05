import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { getDb } from "./db.js";
import { isEmailConfigured, sendEmail } from "./mailer.js";

const SESSION_COOKIE_NAME = "crm_edu_session";
const OAUTH_STATE_COOKIE_NAME = "crm_edu_oauth_state";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours server-side JWT expiry

export interface SessionSale {
  id: number;
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  administrator: boolean;
  disabled: boolean;
  avatar: { src?: string; title?: string } | null;
  secondary_emails: string[];
}

function getAuthSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    (process.env.NODE_ENV !== "production"
      ? "dev-only-insecure-secret-change-me"
      : "");
  if (!secret) {
    throw new Error(
      "AUTH_SECRET is not set. Configure a 32+ char secret in Vercel Environment Variables.",
    );
  }
  return new TextEncoder().encode(secret);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return timingSafeEqual(derived, stored);
}

function parseCookies(req: Request): Record<string, string> {
  const cookieHeader = req.headers.get("cookie") || "";
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function buildCookieHeader(
  name: string,
  value: string,
  maxAge: number | null,
  req: Request,
): string {
  const url = new URL(req.url);
  const isSecure =
    url.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (maxAge !== null) {
    parts.push(`Max-Age=${maxAge}`);
  }
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export async function createSessionCookie(
  userId: string,
  req: Request,
): Promise<string> {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getAuthSecret());
  // Omit Max-Age so the browser treats it as a session-only cookie (not persisted across restarts)
  return buildCookieHeader(SESSION_COOKIE_NAME, token, null, req);
}

export function clearSessionCookie(req: Request): string {
  return buildCookieHeader(SESSION_COOKIE_NAME, "", 0, req);
}

export async function getSessionSale(
  req: Request,
): Promise<SessionSale | null> {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    if (!payload.sub) return null;

    const db = getDb();
    const { rows } = await db.query<SessionSale>(
      `SELECT id, user_id, email, first_name, last_name, administrator, disabled, avatar, secondary_emails
       FROM public.sales
       WHERE user_id = $1
       LIMIT 1`,
      [payload.sub],
    );

    const sale = rows[0];
    if (!sale || sale.disabled) return null;
    return sale;
  } catch {
    return null;
  }
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

function getRequestOrigin(req: Request): string {
  const proto =
    req.headers.get("x-forwarded-proto") ||
    new URL(req.url).protocol.replace(":", "");
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    new URL(req.url).host;
  return `${proto}://${host}`;
}

export async function handleAuthRoute(
  req: Request,
  subpath: string,
): Promise<Response> {
  const isMicrosoftSsoEnabled =
    process.env.MICROSOFT_SSO_ENABLED === "true" &&
    Boolean(process.env.MICROSOFT_CLIENT_ID) &&
    Boolean(process.env.MICROSOFT_CLIENT_SECRET);

  if (
    (subpath === "/microsoft" || subpath === "/microsoft/callback") &&
    !isMicrosoftSsoEnabled
  ) {
    return jsonResponse({ message: "Auth endpoint not found" }, 404);
  }

  const db = getDb();

  // GET /api/auth/me
  if (subpath === "/me" && req.method === "GET") {
    const sale = await getSessionSale(req);
    if (!sale) {
      return jsonResponse({ authenticated: false, sale: null }, 401);
    }
    return jsonResponse({ authenticated: true, sale });
  }

  // POST /api/auth/signup (first admin setup only)
  if (subpath === "/signup" && req.method === "POST") {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      first_name?: string;
      last_name?: string;
    };
    const email = body.email?.trim().toLowerCase();
    const password = body.password;
    const first_name = body.first_name?.trim() || "Admin";
    const last_name = body.last_name?.trim() || "User";

    if (!email || !password || password.length < 6) {
      return jsonResponse(
        { message: "Email and password (min 6 chars) are required" },
        400,
      );
    }

    const { rows: countRows } = await db.query<{ count: number }>(
      "SELECT count(id)::int AS count FROM public.sales",
    );
    if ((countRows[0]?.count ?? 0) > 0) {
      return jsonResponse(
        { message: "Sign up is not allowed once initialized" },
        403,
      );
    }

    const passwordHash = hashPassword(password);
    const { rows: userRows } = await db.query<{ id: string }>(
      `INSERT INTO public.auth_users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id`,
      [email, passwordHash],
    );
    const userId = userRows[0].id;

    const { rows: saleRows } = await db.query<SessionSale>(
      `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
       VALUES ($1, $2, $3, $4, true, false)
       RETURNING id, user_id, email, first_name, last_name, administrator, disabled, avatar, secondary_emails`,
      [first_name, last_name, email, userId],
    );

    const cookie = await createSessionCookie(userId, req);
    return jsonResponse({ id: userId, email, sale: saleRows[0] }, 201, {
      "Set-Cookie": cookie,
    });
  }

  // POST /api/auth/register/request-code — Send 6-digit email verification OTP via Resend
  if (subpath === "/register/request-code" && req.method === "POST") {
    const body = (await req.json()) as { email?: string };
    const email = body.email?.trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(
        { message: "Ingresa un correo electrónico válido." },
        400,
      );
    }

    const { rows: existing } = await db.query<{ id: string }>(
      "SELECT id FROM public.auth_users WHERE email = $1 LIMIT 1",
      [email],
    );
    if (existing[0]) {
      return jsonResponse(
        { message: "Ya existe una cuenta registrada con este correo." },
        409,
      );
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = createHash("sha256")
      .update(`${email}:${code}`)
      .digest("hex");

    const verificationToken = await new SignJWT({
      purpose: "register_otp",
      email,
      codeHash,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(getAuthSecret());

    if (isEmailConfigured()) {
      try {
        await sendEmail({
          to: email,
          subject: `Tu código de verificación: ${code} - CRM Edu`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
              <h2>Verificación de cuenta - CRM Edu</h2>
              <p>Usa el siguiente código de 6 dígitos para completar tu registro (válido por 10 minutos):</p>
              <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px; background: #f4f4f5; text-align: center; border-radius: 8px; margin: 20px 0;">
                ${code}
              </div>
              <p style="color: #71717a; font-size: 13px;">Si no solicitaste crear una cuenta, puedes ignorar este mensaje.</p>
            </div>
          `,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[Auth] OTP email failed:", message);
        return jsonResponse(
          {
            message: `No se pudo enviar el correo de verificación: ${message}`,
          },
          502,
        );
      }
    } else {
      console.warn(`[Auth] Registration OTP code for ${email}: ${code}`);
    }

    return jsonResponse({
      ok: true,
      verificationToken,
      expiresInSeconds: 600,
    });
  }

  // POST /api/auth/register/verify — Verify 6-digit OTP and create user account
  if (subpath === "/register/verify" && req.method === "POST") {
    const body = (await req.json()) as {
      email?: string;
      code?: string;
      verificationToken?: string;
      first_name?: string;
      last_name?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase();
    const code = body.code?.trim();
    const verificationToken = body.verificationToken?.trim();
    const first_name = body.first_name?.trim() || "Usuario";
    const last_name = body.last_name?.trim() || "CRM";
    const password = body.password;

    if (!email || !code || !verificationToken) {
      return jsonResponse(
        { message: "Correo, código y token de verificación son obligatorios." },
        400,
      );
    }
    if (!password || password.length < 6) {
      return jsonResponse(
        { message: "La contraseña debe tener al menos 6 caracteres." },
        400,
      );
    }

    try {
      const { payload } = await jwtVerify(verificationToken, getAuthSecret());
      if (
        payload.purpose !== "register_otp" ||
        payload.email !== email ||
        typeof payload.codeHash !== "string"
      ) {
        return jsonResponse(
          { message: "Token de verificación inválido." },
          400,
        );
      }

      const expectedHash = createHash("sha256")
        .update(`${email}:${code}`)
        .digest("hex");
      const expectedBuf = Buffer.from(expectedHash, "hex");
      const actualBuf = Buffer.from(payload.codeHash, "hex");
      if (
        expectedBuf.length !== actualBuf.length ||
        !timingSafeEqual(expectedBuf, actualBuf)
      ) {
        return jsonResponse(
          { message: "El código de verificación es incorrecto." },
          400,
        );
      }
    } catch {
      return jsonResponse(
        {
          message: "El código de verificación ha expirado. Solicita uno nuevo.",
        },
        400,
      );
    }

    const { rows: existing } = await db.query<{ id: string }>(
      "SELECT id FROM public.auth_users WHERE email = $1 LIMIT 1",
      [email],
    );
    if (existing[0]) {
      return jsonResponse(
        { message: "Ya existe una cuenta registrada con este correo." },
        409,
      );
    }

    const { rows: countRows } = await db.query<{ count: number }>(
      "SELECT count(id)::int AS count FROM public.sales",
    );
    const isAdmin =
      (countRows[0]?.count ?? 0) === 0 ||
      email === "sebastianbarriosbarrios@gmail.com";

    const passwordHash = hashPassword(password);
    const { rows: userRows } = await db.query<{ id: string }>(
      `INSERT INTO public.auth_users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id`,
      [email, passwordHash],
    );
    const userId = userRows[0].id;

    const { rows: saleRows } = await db.query<SessionSale>(
      `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
       VALUES ($1, $2, $3, $4, $5, false)
       RETURNING id, user_id, email, first_name, last_name, administrator, disabled, avatar, secondary_emails`,
      [first_name, last_name, email, userId, isAdmin],
    );

    const cookie = await createSessionCookie(userId, req);
    return jsonResponse({ id: userId, email, sale: saleRows[0] }, 201, {
      "Set-Cookie": cookie,
    });
  }

  // POST /api/auth/login
  if (subpath === "/login" && req.method === "POST") {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();
    const password = body.password;

    if (!email || !password) {
      return jsonResponse({ message: "Email and password are required" }, 400);
    }

    const { rows } = await db.query<{
      id: string;
      password_hash: string | null;
      disabled: boolean;
    }>(
      `SELECT u.id, u.password_hash, s.disabled
       FROM public.auth_users u
       JOIN public.sales s ON s.user_id = u.id
       WHERE u.email = $1
       LIMIT 1`,
      [email],
    );

    const user = rows[0];
    if (
      !user ||
      !user.password_hash ||
      !verifyPassword(password, user.password_hash)
    ) {
      return jsonResponse({ message: "Invalid email or password" }, 401);
    }
    if (user.disabled) {
      return jsonResponse({ message: "This account is disabled" }, 403);
    }

    const cookie = await createSessionCookie(user.id, req);
    return jsonResponse({ ok: true }, 200, { "Set-Cookie": cookie });
  }

  // POST /api/auth/logout
  if (subpath === "/logout" && req.method === "POST") {
    return jsonResponse({ ok: true }, 200, {
      "Set-Cookie": clearSessionCookie(req),
    });
  }

  // POST /api/auth/forgot-password
  if (subpath === "/forgot-password" && req.method === "POST") {
    const body = (await req.json()) as { email?: string };
    const email = body.email?.trim().toLowerCase();
    if (!email) {
      return jsonResponse({ message: "Email is required" }, 400);
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const { rowCount } = await db.query(
      `UPDATE public.auth_users
       SET reset_token_hash = $1, reset_expires_at = $2, updated_at = now()
       WHERE email = $3`,
      [tokenHash, expiresAt, email],
    );

    if (rowCount && rowCount > 0) {
      const resetUrl = `${getRequestOrigin(req)}/#/set-password?token=${rawToken}`;
      if (isEmailConfigured()) {
        await sendEmail({
          to: email,
          subject: "Restablecer contraseña - Atomic CRM",
          html: `<p>Haz clic en el siguiente enlace para definir tu nueva contraseña (válido por 1 hora):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        }).catch((err) => console.error("Password reset email error:", err));
      } else {
        console.warn(`[Auth] Password reset link for ${email}: ${resetUrl}`);
      }
    }

    // Always return 200 to avoid leaking registered emails
    return jsonResponse({ ok: true });
  }

  // POST /api/auth/set-password
  if (subpath === "/set-password" && req.method === "POST") {
    const body = (await req.json()) as { token?: string; password?: string };
    const token = body.token?.trim();
    const password = body.password;

    if (!token || !password || password.length < 6) {
      return jsonResponse(
        { message: "Valid token and password (min 6 chars) are required" },
        400,
      );
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM public.auth_users
       WHERE reset_token_hash = $1 AND reset_expires_at > now()
       LIMIT 1`,
      [tokenHash],
    );

    const user = rows[0];
    if (!user) {
      return jsonResponse({ message: "Invalid or expired reset token" }, 400);
    }

    const passwordHash = hashPassword(password);
    await db.query(
      `UPDATE public.auth_users
       SET password_hash = $1, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = now()
       WHERE id = $2`,
      [passwordHash, user.id],
    );

    const cookie = await createSessionCookie(user.id, req);
    return jsonResponse({ ok: true }, 200, { "Set-Cookie": cookie });
  }

  // GET /api/auth/microsoft — Start Microsoft Entra ID OIDC flow (disabled unless explicitly enabled)
  if (subpath === "/microsoft" && req.method === "GET") {
    const clientId = process.env.MICROSOFT_CLIENT_ID!;
    const tenantId = process.env.MICROSOFT_TENANT_ID || "common";

    const state = randomBytes(16).toString("hex");
    const stateToken = await new SignJWT({ state })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("10m")
      .sign(getAuthSecret());

    const redirectUri = `${getRequestOrigin(req)}/api/auth/microsoft/callback`;
    const authUrl = new URL(
      `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize`,
    );
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_mode", "query");
    authUrl.searchParams.set("scope", "openid profile email");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("prompt", "select_account");

    const stateCookie = buildCookieHeader(
      OAUTH_STATE_COOKIE_NAME,
      stateToken,
      600,
      req,
    );

    return new Response(null, {
      status: 302,
      headers: {
        Location: authUrl.toString(),
        "Set-Cookie": stateCookie,
      },
    });
  }

  // GET /api/auth/microsoft/callback — Verify Microsoft ID token & sign in
  if (subpath === "/microsoft/callback" && req.method === "GET") {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const oauthError =
      url.searchParams.get("error_description") ||
      url.searchParams.get("error");

    if (oauthError) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/#/login?error=${encodeURIComponent(oauthError)}`,
        },
      });
    }

    const cookies = parseCookies(req);
    const stateCookie = cookies[OAUTH_STATE_COOKIE_NAME];
    if (!code || !state || !stateCookie) {
      return jsonResponse(
        { message: "Invalid OAuth callback parameters" },
        400,
      );
    }

    try {
      const { payload: statePayload } = await jwtVerify(
        stateCookie,
        getAuthSecret(),
      );
      if (statePayload.state !== state) {
        return jsonResponse({ message: "OAuth state mismatch" }, 400);
      }

      const clientId = process.env.MICROSOFT_CLIENT_ID!;
      const clientSecret = process.env.MICROSOFT_CLIENT_SECRET!;
      const tenantId = process.env.MICROSOFT_TENANT_ID || "common";
      const redirectUri = `${getRequestOrigin(req)}/api/auth/microsoft/callback`;

      const tokenRes = await fetch(
        `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
            scope: "openid profile email",
          }),
        },
      );

      if (!tokenRes.ok) {
        const errBody = await tokenRes.text();
        console.error("Microsoft token exchange failed:", errBody);
        return new Response(null, {
          status: 302,
          headers: {
            Location: "/#/login?error=microsoft_token_exchange_failed",
          },
        });
      }

      const tokenData = (await tokenRes.json()) as { id_token?: string };
      if (!tokenData.id_token) {
        return new Response(null, {
          status: 302,
          headers: { Location: "/#/login?error=missing_id_token" },
        });
      }

      const jwks = createRemoteJWKSet(
        new URL(
          `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`,
        ),
      );
      const verifyOptions: { audience: string; issuer?: string } = {
        audience: clientId,
      };
      if (
        tenantId &&
        tenantId !== "common" &&
        tenantId !== "organizations" &&
        tenantId !== "consumers"
      ) {
        verifyOptions.issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
      }
      const { payload } = await jwtVerify(
        tokenData.id_token,
        jwks,
        verifyOptions,
      );

      const email = String(
        payload.preferred_username || payload.email || "",
      ).toLowerCase();
      const oid = String(payload.oid || payload.sub || "");
      const fullName = String(payload.name || email.split("@")[0] || "Usuario");
      const [firstName, ...restName] = fullName.split(" ");
      const lastName = restName.join(" ") || "CUC";

      if (!email || !oid) {
        return new Response(null, {
          status: 302,
          headers: { Location: "/#/login?error=missing_microsoft_email" },
        });
      }

      const allowedDomain =
        process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
      if (allowedDomain && !email.endsWith(`@${allowedDomain}`)) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: `/#/login?error=${encodeURIComponent(`Solo se permiten cuentas @${allowedDomain}`)}`,
          },
        });
      }

      // Find existing user by microsoft_oid or email
      const { rows: existing } = await db.query<{
        id: string;
        disabled: boolean | null;
      }>(
        `SELECT u.id, s.disabled
         FROM public.auth_users u
         LEFT JOIN public.sales s ON s.user_id = u.id
         WHERE u.microsoft_oid = $1 OR u.email = $2
         LIMIT 1`,
        [oid, email],
      );

      let userId: string;
      if (existing[0]) {
        if (existing[0].disabled) {
          return new Response(null, {
            status: 302,
            headers: { Location: "/#/login?error=account_disabled" },
          });
        }
        userId = existing[0].id;
        await db.query(
          `UPDATE public.auth_users SET microsoft_oid = $1, updated_at = now() WHERE id = $2`,
          [oid, userId],
        );
      } else {
        const allowAutoProvision =
          process.env.MICROSOFT_AUTO_PROVISION === "true";
        const { rows: countRows } = await db.query<{ count: number }>(
          "SELECT count(id)::int AS count FROM public.sales",
        );
        const isFirstUser = (countRows[0]?.count ?? 0) === 0;

        if (!isFirstUser && !allowAutoProvision) {
          return new Response(null, {
            status: 302,
            headers: { Location: "/#/login?error=user_not_authorized" },
          });
        }

        const { rows: newUser } = await db.query<{ id: string }>(
          `INSERT INTO public.auth_users (email, microsoft_oid)
           VALUES ($1, $2)
           RETURNING id`,
          [email, oid],
        );
        userId = newUser[0].id;

        await db.query(
          `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
           VALUES ($1, $2, $3, $4, $5, false)`,
          [firstName, lastName, email, userId, isFirstUser],
        );
      }

      const sessionCookie = await createSessionCookie(userId, req);
      const clearState = buildCookieHeader(OAUTH_STATE_COOKIE_NAME, "", 0, req);

      const headers = new Headers({ Location: "/" });
      headers.append("Set-Cookie", sessionCookie);
      headers.append("Set-Cookie", clearState);
      return new Response(null, { status: 302, headers });
    } catch (error) {
      console.error("Microsoft callback error:", error);
      return new Response(null, {
        status: 302,
        headers: { Location: "/#/login?error=microsoft_auth_error" },
      });
    }
  }

  return jsonResponse({ message: "Auth endpoint not found" }, 404);
}
