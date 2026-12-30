import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { getDb } from "./db.js";
import { isEmailConfigured, sendEmail } from "./mailer.js";
import {
  checkDistributedRateLimit,
  getCanonicalBaseUrl,
  getClientIp,
  parseJsonBody,
} from "./security.js";

const scryptAsync = promisify(scrypt);

const SESSION_COOKIE_NAME = "crm_edu_session";
const OAUTH_STATE_COOKIE_NAME = "crm_edu_oauth_state";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours server-side JWT expiry
const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return timingSafeEqual(derived, stored);
}

export async function verifyPasswordAsync(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const stored = Buffer.from(keyHex, "hex");
  if (derived.length !== stored.length) return false;
  return timingSafeEqual(derived, stored);
}

function computeOtpHmac(email: string, salt: string, code: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(`${email}:${salt}:${code}`, "utf8")
    .digest("hex");
}

function parseCookies(req: Request): Record<string, string> {
  const cookieHeader = req.headers.get("cookie") || "";
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        // Ignore malformed percent-encoded cookie values
      }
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
  return getCanonicalBaseUrl(req);
}

function isAllowedEmailDomain(email: string): boolean {
  const allowedDomain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!allowedDomain) return true;
  return email.endsWith(`@${allowedDomain}`);
}

function rateLimitExceededResponse(retryAfterSeconds: number): Response {
  return jsonResponse(
    {
      message:
        "Demasiados intentos en poco tiempo. Espera unos minutos e intenta nuevamente.",
    },
    429,
    { "Retry-After": String(retryAfterSeconds) },
  );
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
  const isProd = process.env.NODE_ENV === "production";

  // GET /api/auth/me
  if (subpath === "/me" && req.method === "GET") {
    const sale = await getSessionSale(req);
    if (!sale) {
      return jsonResponse({ authenticated: false, sale: null }, 401);
    }
    return jsonResponse({ authenticated: true, sale });
  }

  // POST /api/auth/signup — Retired in favor of scripts/seed-admin.mjs
  if (subpath === "/signup" && req.method === "POST") {
    return jsonResponse(
      {
        message:
          "El endpoint de registro inicial ha sido retirado. Usa scripts/seed-admin.mjs para crear el administrador inicial.",
      },
      410,
    );
  }

  // POST /api/auth/register/request-code — Send 6-digit email verification OTP stored in Postgres
  if (subpath === "/register/request-code" && req.method === "POST") {
    const ip = getClientIp(req);
    const ipLimit = await checkDistributedRateLimit(
      db,
      `otp_req_ip:${ip}`,
      8,
      900,
    );
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSeconds);
    }

    const body = await parseJsonBody<{ email?: string }>(req);
    const email = body?.email?.trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(
        { message: "Ingresa un correo electrónico válido." },
        400,
      );
    }

    const emailLimit = await checkDistributedRateLimit(
      db,
      `otp_req_email:${email}`,
      4,
      900,
    );
    if (!emailLimit.allowed) {
      return rateLimitExceededResponse(emailLimit.retryAfterSeconds);
    }

    const { rows: countRows } = await db.query<{ count: number }>(
      "SELECT count(id)::int AS count FROM public.sales",
    );
    const isFirstUser = (countRows[0]?.count ?? 0) === 0;
    const publicSignupEnabled = process.env.PUBLIC_SIGNUP_ENABLED === "true";

    if (!isFirstUser && !publicSignupEnabled) {
      return jsonResponse(
        {
          message:
            "El registro público está cerrado. Solicita a un administrador que cree tu cuenta.",
        },
        403,
      );
    }

    if (!isFirstUser && !isAllowedEmailDomain(email)) {
      const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
      return jsonResponse(
        {
          message: `Solo se permiten correos institucionales @${domain}.`,
        },
        403,
      );
    }

    const { rows: existing } = await db.query<{ id: string }>(
      "SELECT id FROM public.auth_users WHERE email = $1 LIMIT 1",
      [email],
    );
    // Avoid account enumeration (409 leak): respond identically without sending an OTP
    if (existing[0]) {
      return jsonResponse({
        ok: true,
        verificationToken: randomUUID(),
        expiresInSeconds: OTP_TTL_SECONDS,
      });
    }

    const code = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString("hex");
    const codeHmac = computeOtpHmac(email, salt, code);
    const challengeId = randomUUID();

    await db.query(
      `INSERT INTO public.register_otps (challenge_id, email, salt, code_hmac, attempts, max_attempts, expires_at)
       VALUES ($1, $2, $3, $4, 0, $5, now() + ($6 || ' seconds')::interval)`,
      [
        challengeId,
        email,
        salt,
        codeHmac,
        OTP_MAX_ATTEMPTS,
        String(OTP_TTL_SECONDS),
      ],
    );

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
        console.error("[Auth] OTP email failed:", err);
        return jsonResponse(
          {
            message:
              "No se pudo enviar el correo de verificación en este momento.",
          },
          502,
        );
      }
    } else if (!isProd) {
      console.warn(`[Auth] Registration OTP code for ${email}: ${code}`);
    }

    return jsonResponse({
      ok: true,
      verificationToken: challengeId,
      expiresInSeconds: OTP_TTL_SECONDS,
    });
  }

  // POST /api/auth/register/verify — Verify 6-digit OTP server-side and create user account
  if (subpath === "/register/verify" && req.method === "POST") {
    const ip = getClientIp(req);
    const ipLimit = await checkDistributedRateLimit(
      db,
      `otp_verify_ip:${ip}`,
      15,
      900,
    );
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSeconds);
    }

    const body = await parseJsonBody<{
      email?: string;
      code?: string;
      verificationToken?: string;
      first_name?: string;
      last_name?: string;
      password?: string;
    }>(req);

    const email = body?.email?.trim().toLowerCase();
    const code = body?.code?.trim();
    const challengeId = body?.verificationToken?.trim();
    const first_name = body?.first_name?.trim() || "Usuario";
    const last_name = body?.last_name?.trim() || "CRM";
    const password = body?.password;

    if (!email || !code || !challengeId || !UUID_REGEX.test(challengeId)) {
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

    const { rows: countRows } = await db.query<{ count: number }>(
      "SELECT count(id)::int AS count FROM public.sales",
    );
    const isFirstUser = (countRows[0]?.count ?? 0) === 0;
    const publicSignupEnabled = process.env.PUBLIC_SIGNUP_ENABLED === "true";

    if (!isFirstUser && !publicSignupEnabled) {
      return jsonResponse(
        {
          message:
            "El registro público está cerrado. Solicita a un administrador que cree tu cuenta.",
        },
        403,
      );
    }

    if (!isFirstUser && !isAllowedEmailDomain(email)) {
      const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
      return jsonResponse(
        {
          message: `Solo se permiten correos institucionales @${domain}.`,
        },
        403,
      );
    }

    const { rows: otpRows } = await db.query<{
      challenge_id: string;
      email: string;
      salt: string;
      code_hmac: string;
      attempts: number;
      max_attempts: number;
    }>(
      `SELECT challenge_id, email, salt, code_hmac, attempts, max_attempts
       FROM public.register_otps
       WHERE challenge_id = $1
         AND email = $2
         AND consumed_at IS NULL
         AND expires_at > now()
       LIMIT 1`,
      [challengeId, email],
    );

    const otp = otpRows[0];
    if (!otp) {
      return jsonResponse(
        {
          message: "El código de verificación ha expirado. Solicita uno nuevo.",
        },
        400,
      );
    }

    if (otp.attempts >= otp.max_attempts) {
      return jsonResponse(
        {
          message:
            "Demasiados intentos fallidos con este código. Solicita uno nuevo.",
        },
        429,
      );
    }

    const expectedHmac = computeOtpHmac(email, otp.salt, code);
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    const actualBuf = Buffer.from(otp.code_hmac, "hex");
    const isMatch =
      expectedBuf.length === actualBuf.length &&
      timingSafeEqual(expectedBuf, actualBuf);

    if (!isMatch) {
      await db.query(
        `UPDATE public.register_otps SET attempts = attempts + 1 WHERE challenge_id = $1`,
        [challengeId],
      );
      return jsonResponse(
        { message: "El código de verificación es incorrecto." },
        400,
      );
    }

    const { rows: existing } = await db.query<{ id: string }>(
      "SELECT id FROM public.auth_users WHERE email = $1 LIMIT 1",
      [email],
    );
    if (existing[0]) {
      return jsonResponse(
        { message: "No se pudo completar el registro con este correo." },
        400,
      );
    }

    const passwordHash = await hashPasswordAsync(password);
    const client = await db.connect();
    let userId: string;
    let createdSale: SessionSale;
    try {
      await client.query("BEGIN");
      const consumed = await client.query(
        `UPDATE public.register_otps
         SET consumed_at = now()
         WHERE challenge_id = $1 AND consumed_at IS NULL AND expires_at > now()
         RETURNING challenge_id`,
        [challengeId],
      );
      if ((consumed.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return jsonResponse(
          {
            message:
              "El código de verificación ya fue usado o expiró. Solicita uno nuevo.",
          },
          400,
        );
      }

      const { rows: countInTx } = await client.query<{ count: number }>(
        "SELECT count(id)::int AS count FROM public.sales",
      );
      const isAdmin = (countInTx[0]?.count ?? 0) === 0;

      const { rows: userRows } = await client.query<{ id: string }>(
        `INSERT INTO public.auth_users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id`,
        [email, passwordHash],
      );
      userId = userRows[0].id;

      const { rows: saleRows } = await client.query<SessionSale>(
        `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
         VALUES ($1, $2, $3, $4, $5, false)
         RETURNING id, user_id, email, first_name, last_name, administrator, disabled, avatar, secondary_emails`,
        [first_name, last_name, email, userId, isAdmin],
      );
      createdSale = saleRows[0];
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    const cookie = await createSessionCookie(userId, req);
    return jsonResponse({ id: userId, email, sale: createdSale }, 201, {
      "Set-Cookie": cookie,
    });
  }

  // POST /api/auth/login
  if (subpath === "/login" && req.method === "POST") {
    const ip = getClientIp(req);
    const ipLimit = await checkDistributedRateLimit(
      db,
      `login_ip:${ip}`,
      20,
      900,
    );
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSeconds);
    }

    const body = await parseJsonBody<{ email?: string; password?: string }>(
      req,
    );
    const email = body?.email?.trim().toLowerCase();
    const password = body?.password;

    if (!email || !password) {
      return jsonResponse({ message: "Email and password are required" }, 400);
    }

    const emailLimit = await checkDistributedRateLimit(
      db,
      `login_email:${email}`,
      10,
      900,
    );
    if (!emailLimit.allowed) {
      return rateLimitExceededResponse(emailLimit.retryAfterSeconds);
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
      !(await verifyPasswordAsync(password, user.password_hash))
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
    const ip = getClientIp(req);
    const ipLimit = await checkDistributedRateLimit(
      db,
      `forgot_ip:${ip}`,
      10,
      900,
    );
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSeconds);
    }

    const body = await parseJsonBody<{ email?: string }>(req);
    const email = body?.email?.trim().toLowerCase();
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
          subject: "Restablecer contraseña - CRM Edu",
          html: `<p>Haz clic en el siguiente enlace para definir tu nueva contraseña (válido por 1 hora):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        }).catch((err) => console.error("Password reset email error:", err));
      } else if (!isProd) {
        console.warn(`[Auth] Password reset link for ${email}: ${resetUrl}`);
      }
    }

    // Always return 200 to avoid leaking registered emails
    return jsonResponse({ ok: true });
  }

  // POST /api/auth/set-password
  if (subpath === "/set-password" && req.method === "POST") {
    const ip = getClientIp(req);
    const ipLimit = await checkDistributedRateLimit(
      db,
      `set_pwd_ip:${ip}`,
      15,
      900,
    );
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSeconds);
    }

    const body = await parseJsonBody<{ token?: string; password?: string }>(
      req,
    );
    const token = body?.token?.trim();
    const password = body?.password;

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

    const passwordHash = await hashPasswordAsync(password);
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
          signal: AbortSignal.timeout(10_000),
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
