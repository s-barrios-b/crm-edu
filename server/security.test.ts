import type { Pool } from "@neondatabase/serverless";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleAuthRoute } from "./auth.js";
import * as dbModule from "./db.js";
import { WRITABLE_RESOURCES } from "./queryBuilder.js";
import { handleDataRoute } from "./routes/dataRoutes.js";
import { handleStorageRoute } from "./routes/storageRoutes.js";
import {
  getCanonicalBaseUrl,
  isSameOriginRequest,
  sanitizeServerEmailHtml,
} from "./security.js";

describe("Security hardening (Phase 2.5)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.APP_BASE_URL;
    delete process.env.PUBLIC_SIGNUP_ENABLED;
    delete process.env.ALLOWED_EMAIL_DOMAIN;
  });

  it("removes 'sales' from WRITABLE_RESOURCES to block privilege escalation via /api/data/sales", async () => {
    expect(WRITABLE_RESOURCES.has("sales")).toBe(false);

    const db = { query: vi.fn() } as unknown as Pool;
    const res = await handleDataRoute(
      new Request("https://app.test/api/data/sales/1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { administrator: true } }),
      }),
      "/data/sales/1",
      db,
      {
        id: 2,
        user_id: "u-2",
        email: "gestor@cuc.edu.co",
        first_name: "Ana",
        last_name: "Gestora",
        administrator: false,
        disabled: false,
        avatar: null,
        secondary_emails: [],
      },
    );

    expect(res?.status).toBe(405);
    expect(db.query).not.toHaveBeenCalled();
  });

  it("retires /api/auth/signup with 410 Gone", async () => {
    const db = { query: vi.fn() } as unknown as Pool;
    vi.spyOn(dbModule, "getDb").mockReturnValue(db);

    const res = await handleAuthRoute(
      new Request("https://app.test/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "a@b.com",
          password: "password123",
        }),
      }),
      "/signup",
    );

    expect(res.status).toBe(410);
  });

  it("blocks public self-registration when system is already initialized and PUBLIC_SIGNUP_ENABLED is not true", async () => {
    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("public.auth_rate_limits")) {
          return {
            rows: [
              {
                hits: 1,
                reset_at: new Date(Date.now() + 60_000).toISOString(),
              },
            ],
          };
        }
        if (sql.includes("count(id)::int")) {
          return { rows: [{ count: 1 }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    vi.spyOn(dbModule, "getDb").mockReturnValue(db);

    const res = await handleAuthRoute(
      new Request("https://app.test/api/auth/register/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "external@evil.com" }),
      }),
      "/register/request-code",
    );

    expect(res.status).toBe(403);
  });

  it("sanitizes dangerous HTML tags, event handlers, and protocols on the server", () => {
    const dirty =
      '<p onclick="alert(1)">Hola</p><script>steal()</script><a href="javascript:alert(2)">Click</a><img src=x onerror="alert(3)" /><iframe src="https://evil.com"></iframe>';
    const clean = sanitizeServerEmailHtml(dirty);

    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("<iframe");
    expect(clean).toContain("<p>Hola</p>");
    expect(clean).toContain('href="#"');
  });

  it("uses APP_BASE_URL for canonical origin and rejects cross-site Origin mutations", () => {
    process.env.APP_BASE_URL = "https://crm-edu.cuc.edu.co";
    const spoofed = new Request("https://crm-edu.cuc.edu.co/api/auth/me", {
      headers: { "x-forwarded-host": "evil.attacker.example" },
    });
    expect(getCanonicalBaseUrl(spoofed)).toBe("https://crm-edu.cuc.edu.co");

    const crossSite = new Request("https://crm-edu.cuc.edu.co/api/periods", {
      method: "POST",
      headers: {
        origin: "https://evil.attacker.example",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(isSameOriginRequest(crossSite)).toBe(false);

    const sameOrigin = new Request("https://crm-edu.cuc.edu.co/api/periods", {
      method: "POST",
      headers: {
        origin: "https://crm-edu.cuc.edu.co",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(isSameOriginRequest(sameOrigin)).toBe(true);
  });

  it("blocks non-admin deletion of unowned R2 objects (IDOR)", async () => {
    process.env.R2_ENDPOINT = "https://example.r2.cloudflarestorage.com";
    process.env.R2_BUCKET_NAME = "bucket";
    process.env.R2_ACCESS_KEY_ID = "key";
    process.env.R2_SECRET_ACCESS_KEY = "secret";

    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("FROM public.storage_objects")) {
          return { rows: [{ sales_id: 99 }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handleStorageRoute(
      new Request("https://app.test/api/storage/attachments/secret.pdf", {
        method: "DELETE",
      }),
      new URL("https://app.test/api/storage/attachments/secret.pdf"),
      "/storage/attachments/secret.pdf",
      db,
      {
        id: 2,
        user_id: "u-2",
        email: "gestor@cuc.edu.co",
        first_name: "Ana",
        last_name: "Gestora",
        administrator: false,
        disabled: false,
        avatar: null,
        secondary_emails: [],
      },
    );

    expect(res?.status).toBe(403);
    delete process.env.R2_ENDPOINT;
    delete process.env.R2_BUCKET_NAME;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
  });
});
