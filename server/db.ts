import { Pool, types } from "@neondatabase/serverless";

// Parse PostgreSQL bigint (OID 20) as JS number to match PostgREST / ra-core expectations
types.setTypeParser(20, (value: string) => Number(value));

// Parse PostgreSQL bigint[] (OID 1016) as JS number[]
types.setTypeParser(1016, (value: string) => {
  if (!value || value === "{}") return [];
  return value
    .slice(1, -1)
    .split(",")
    .filter((v) => v.length > 0 && v !== "NULL")
    .map((v) => Number(v));
});

let poolInstance: Pool | null = null;

const TRANSIENT_PG_CODES = new Set([
  "08000", // connection_exception
  "08003", // connection_does_not_exist
  "08006", // connection_failure
  "57P01", // admin_shutdown (Neon auto-suspend)
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "53300", // too_many_connections
]);

export function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  if (err.code && TRANSIENT_PG_CODES.has(err.code)) return true;
  const msg = (err.message ?? "").toLowerCase();
  return (
    msg.includes("connection terminated") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("timeout exceeded when trying to connect") ||
    msg.includes("too many clients") ||
    msg.includes("socket hang up")
  );
}

export function resetDbPool(): void {
  if (poolInstance) {
    const old = poolInstance;
    poolInstance = null;
    old.end().catch(() => {
      // Ignore cleanup errors on already-broken pool
    });
  }
}

export function getDb(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Set it in .env or Vercel Environment Variables.",
      );
    }
    const pool = new Pool({
      connectionString,
      // Conservative limits for Vercel Hobby serverless + Neon Free pooler
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
    });
    // Prevent unhandled 'error' events from crashing the serverless function on Neon auto-suspend
    pool.on("error", (err: unknown) => {
      console.error("[Neon Pool Error]", err);
      if (poolInstance === pool) {
        poolInstance = null;
      }
    });
    poolInstance = pool;
  }
  return poolInstance;
}
