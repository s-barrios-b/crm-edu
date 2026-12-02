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

export function getDb(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Set it in .env or Vercel Environment Variables.",
      );
    }
    poolInstance = new Pool({ connectionString });
  }
  return poolInstance;
}
