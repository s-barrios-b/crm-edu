import type { Pool } from "@neondatabase/serverless";

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function parseJsonBody<T = Record<string, unknown>>(
  req: Request,
): Promise<T | null> {
  try {
    const parsed = (await req.json()) as unknown;
    if (parsed === null || typeof parsed !== "object") {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

/**
 * Returns a canonical origin without blindly trusting client-supplied Host headers.
 * Prevents Host Header Injection in password-reset links and OAuth redirect URIs.
 */
export function getCanonicalBaseUrl(req: Request): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Ignore malformed APP_BASE_URL and continue to safe fallbacks
    }
  }

  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost) {
    return `https://${prodHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  // Safe local dev fallback (ignores untrusted x-forwarded-host)
  return new URL(req.url).origin;
}

/**
 * Lightweight Origin / Sec-Fetch-Site CSRF defense for cookie-authenticated mutations.
 */
export function isSameOriginRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite && secFetchSite === "cross-site") {
    return false;
  }

  const origin = req.headers.get("origin");
  if (!origin) {
    // Non-browser clients (curl, server-to-server, Vitest Request) omit Origin
    return true;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).origin;
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>();
  try {
    allowedOrigins.add(new URL(req.url).origin);
  } catch {
    // ignore
  }
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) {
    try {
      allowedOrigins.add(new URL(configured).origin);
    } catch {
      // ignore
    }
  }
  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost) {
    allowedOrigins.add(
      `https://${prodHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`,
    );
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    allowedOrigins.add(
      `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`,
    );
  }
  const host = req.headers.get("host")?.trim();
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    new URL(req.url).protocol.replace(":", "");
  if (host) {
    allowedOrigins.add(`${proto}://${host}`);
  }

  return allowedOrigins.has(originHost);
}

/**
 * Atomic, distributed rate limiter backed by PostgreSQL (`public.auth_rate_limits`).
 */
export async function checkDistributedRateLimit(
  db: Pool,
  bucketKey: string,
  maxAttempts: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    const { rows } = await db.query<{
      hits: number;
      reset_at: string;
    }>(
      `INSERT INTO public.auth_rate_limits (bucket_key, hits, reset_at)
       VALUES ($1, 1, now() + ($2 || ' seconds')::interval)
       ON CONFLICT (bucket_key) DO UPDATE SET
         hits = CASE
           WHEN public.auth_rate_limits.reset_at <= now() THEN 1
           ELSE public.auth_rate_limits.hits + 1
         END,
         reset_at = CASE
           WHEN public.auth_rate_limits.reset_at <= now()
             THEN now() + ($2 || ' seconds')::interval
           ELSE public.auth_rate_limits.reset_at
         END
       RETURNING hits, reset_at`,
      [bucketKey, String(windowSeconds)],
    );

    const row = rows[0];
    if (!row) return { allowed: true, retryAfterSeconds: 0 };

    const resetMs = new Date(row.reset_at).getTime();
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((resetMs - Date.now()) / 1000),
    );
    return {
      allowed: Number(row.hits) <= maxAttempts,
      retryAfterSeconds,
    };
  } catch (err) {
    // Graceful fallback only if the migration table has not been applied yet
    console.warn("[RateLimit DB Fallback]", err);
    return inMemoryRateLimit(bucketKey, maxAttempts, windowSeconds);
  }
}

const memoryBuckets = new Map<string, { hits: number; resetAt: number }>();

function inMemoryRateLimit(
  bucketKey: string,
  maxAttempts: number,
  windowSeconds: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const current = memoryBuckets.get(bucketKey);
  if (!current || current.resetAt <= now) {
    memoryBuckets.set(bucketKey, {
      hits: 1,
      resetAt: now + windowSeconds * 1000,
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  current.hits += 1;
  return {
    allowed: current.hits <= maxAttempts,
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

export function resetInMemoryRateLimitsForTests(): void {
  memoryBuckets.clear();
}

/**
 * Server-side HTML sanitizer for outbound emails and persisted email templates.
 * Strips executable tags, inline event handlers, javascript:/vbscript:/data:html URLs,
 * and dangerous CSS expressions without requiring jsdom in Vercel serverless runtime.
 */
export function sanitizeServerEmailHtml(input: string): string {
  if (!input) return "";
  let clean = input;

  // Remove dangerous block tags including their contents
  clean = clean.replace(
    /<\s*(script|style|iframe|object|embed|applet|svg|math|form|textarea|select|option|button|input|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );
  // Remove self-closing or unclosed dangerous tags
  clean = clean.replace(
    /<\s*(script|style|iframe|object|embed|applet|svg|math|form|input|link|meta|base|frame|frameset)\b[^>]*\/?>/gi,
    "",
  );

  // Strip inline event handlers (onclick=..., onerror=..., etc.)
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Neutralize dangerous URL protocols in href, src, action, formaction, background
  clean = clean.replace(
    /\b(href|src|action|formaction|background|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*image\/svg)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*image\/svg)[^']*'|(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*image\/svg)[^\s>]*)/gi,
    '$1="#"',
  );

  // Strip srcdoc attributes
  clean = clean.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Neutralize CSS expressions / javascript url() in inline style attributes
  clean = clean.replace(
    /\bstyle\s*=\s*(["'])([\s\S]*?)\1/gi,
    (_match, quote: string, styleBody: string) => {
      const sanitizedStyle = styleBody
        .replace(/expression\s*\([^)]*\)/gi, "")
        .replace(
          /url\s*\(\s*['"]?\s*(?:javascript|vbscript|data:)[^)]*\)/gi,
          "",
        )
        .replace(/-moz-binding\s*:[^;]+/gi, "")
        .replace(/behavior\s*:[^;]+/gi, "");
      return `style=${quote}${sanitizedStyle}${quote}`;
    },
  );

  return clean;
}
