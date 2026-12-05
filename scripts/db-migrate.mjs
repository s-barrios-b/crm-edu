import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "@neondatabase/serverless";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, "../neon/schema.sql");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Error: DATABASE_URL is not set. Add it to your .env file.");
  process.exit(1);
}

const sql = readFileSync(schemaPath, "utf8");
const pool = new Pool({ connectionString: databaseUrl });

try {
  console.warn("Applying Neon PostgreSQL schema from neon/schema.sql...");
  await pool.query(sql);
  console.warn("Neon schema applied successfully.");
} catch (error) {
  console.error("Failed to apply Neon schema:", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
