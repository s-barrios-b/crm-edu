import { randomBytes, scryptSync } from "node:crypto";
import { Pool } from "@neondatabase/serverless";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Error: DATABASE_URL is not set in .env");
  process.exit(1);
}

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const firstName = process.env.ADMIN_FIRST_NAME?.trim() || "Admin";
const lastName = process.env.ADMIN_LAST_NAME?.trim() || "CRM";
const password = process.env.ADMIN_PASSWORD?.trim();

if (!email || !password) {
  console.error(
    "Error: Set ADMIN_EMAIL and ADMIN_PASSWORD in your environment before running seed-admin.mjs.",
  );
  process.exit(1);
}

function hashPassword(plain) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

const pool = new Pool({ connectionString: databaseUrl });

try {
  const passwordHash = hashPassword(password);

  const { rows: existing } = await pool.query(
    `SELECT id FROM public.auth_users WHERE email = $1 LIMIT 1`,
    [email],
  );

  let userId;
  if (existing[0]) {
    userId = existing[0].id;
    await pool.query(
      `UPDATE public.auth_users
       SET password_hash = $1, updated_at = now()
       WHERE id = $2`,
      [passwordHash, userId],
    );
    await pool.query(
      `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
       VALUES ($1, $2, $3, $4, true, false)
       ON CONFLICT (user_id) DO UPDATE
       SET administrator = true, disabled = false, email = EXCLUDED.email`,
      [firstName, lastName, email, userId],
    );
    console.warn(`Admin user updated in Neon: ${email} (user_id=${userId})`);
  } else {
    const { rows: created } = await pool.query(
      `INSERT INTO public.auth_users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id`,
      [email, passwordHash],
    );
    userId = created[0].id;

    await pool.query(
      `INSERT INTO public.sales (first_name, last_name, email, user_id, administrator, disabled)
       VALUES ($1, $2, $3, $4, true, false)`,
      [firstName, lastName, email, userId],
    );
    console.warn(`Admin user created in Neon: ${email} (user_id=${userId})`);
  }
} catch (error) {
  console.error("Failed to seed admin user:", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
