import type { Pool } from "@neondatabase/serverless";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSlaSummaryHtml, handleCronRoute } from "./routes/cronRoutes.js";

describe("SLA Cron Alerts (/api/cron/sla-alerts)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("rejects unauthorized requests when CRON_SECRET does not match", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";
    const db = { query: vi.fn() } as unknown as Pool;

    const res = await handleCronRoute(
      new Request("https://app.test/api/cron/sla-alerts", {
        method: "GET",
        headers: { Authorization: "Bearer wrong-token" },
      }),
      "/cron/sla-alerts",
      db,
    );

    expect(res?.status).toBe(401);
    expect(db.query).not.toHaveBeenCalled();
  });

  it("returns skipped gracefully when email provider is not configured", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    delete process.env.RESEND_API_KEY;
    const db = { query: vi.fn() } as unknown as Pool;

    const res = await handleCronRoute(
      new Request("https://app.test/api/cron/sla-alerts", {
        method: "GET",
        headers: { Authorization: "Bearer super-secret-cron-token" },
      }),
      "/cron/sla-alerts",
      db,
    );

    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { ok: boolean; skipped: boolean };
    expect(body.ok).toBe(true);
    expect(body.skipped).toBe(true);
  });

  it("renders a clean HTML summary with tables for overdue tasks and stale contacts", () => {
    const html = buildSlaSummaryHtml({
      saleName: "Ana Gestora",
      appBaseUrl: "https://crm-edu.vercel.app",
      overdueTasks: [
        {
          id: 1,
          contact_id: 22,
          sales_id: 2,
          text: "Llamar para confirmar entrevista",
          type: "call",
          due_date: "2026-12-01T15:00:00Z",
          contact_name: "Carlos Ruiz",
        },
      ],
      staleContacts: [
        {
          id: 30,
          sales_id: 2,
          contact_name: "María López",
          last_activity: "2026-11-25T10:00:00Z",
          days_inactive: 10,
          programa: "Maestría en Educación",
        },
      ],
    });

    expect(html).toContain("<table");
    expect(html).toContain("Tareas vencidas (1)");
    expect(html).toContain("Contactos sin seguimiento (&gt; 5 días) (1)");
    expect(html).toContain("https://crm-edu.vercel.app/#/contacts/22/show");
    expect(html).toContain("Maestría en Educación");
  });
});
