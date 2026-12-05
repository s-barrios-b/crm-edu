import type { Pool } from "@neondatabase/serverless";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  handlePublicLeadRoute,
  interpolateServerTemplate,
  resetPublicLeadRateLimitForTests,
} from "./routes/publicLeadRoutes.js";

describe("Public Web-to-Lead (/api/public/leads) & Round-Robin", () => {
  afterEach(() => {
    resetPublicLeadRateLimitForTests();
    vi.restoreAllMocks();
  });

  it("silently ignores honeypot spam submissions without touching the DB", async () => {
    const db = { query: vi.fn() } as unknown as Pool;
    const res = await handlePublicLeadRoute(
      new Request("https://app.test/api/public/leads", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({
          first_name: "Bot",
          last_name: "Spam",
          email: "bot@spam.test",
          website: "https://spam.example",
        }),
      }),
      "/public/leads",
      db,
    );

    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { ok: boolean; ignored: boolean };
    expect(body).toEqual({ ok: true, ignored: true });
    expect(db.query).not.toHaveBeenCalled();
  });

  it("creates contact + deal in 'interesado' assigned via round-robin for new leads", async () => {
    let insertedDealStage: unknown = null;
    let insertedContactSalesId: unknown = null;
    let loggedAuditAction: unknown = null;

    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes("FROM public.contacts c")) {
          return { rows: [] }; // no duplicate
        }
        if (sql.includes("FROM public.sales s")) {
          return {
            rows: [
              {
                id: 7,
                first_name: "Ana",
                last_name: "Gestora",
                email: "ana@cuc.edu.co",
              },
            ],
          };
        }
        if (sql.includes("INSERT INTO public.contacts")) {
          insertedContactSalesId = params?.[4];
          return { rows: [{ id: 101 }] };
        }
        if (sql.includes("INSERT INTO public.deals")) {
          insertedDealStage = sql.includes("'interesado'")
            ? "interesado"
            : null;
          return { rows: [{ id: 202 }] };
        }
        if (sql.includes("INSERT INTO public.audit_logs")) {
          loggedAuditAction = params?.[3];
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handlePublicLeadRoute(
      new Request("https://app.test/api/public/leads", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.2" },
        body: JSON.stringify({
          first_name: "Laura",
          last_name: "Gómez",
          email: "laura@example.com",
          phone: "3001234567",
          nivel_posgrado: "Maestría",
          programa_posgrado: "Maestría en Ingeniería",
          modalidad: "Virtual",
          cohorte: "2027-1",
        }),
      }),
      "/public/leads",
      db,
    );

    expect(res?.status).toBe(201);
    const body = (await res?.json()) as {
      ok: boolean;
      contactId: number;
      dealId: number;
      duplicate: boolean;
      assignedSalesId: number;
    };
    expect(body.ok).toBe(true);
    expect(body.contactId).toBe(101);
    expect(body.dealId).toBe(202);
    expect(body.duplicate).toBe(false);
    expect(body.assignedSalesId).toBe(7);
    expect(insertedContactSalesId).toBe(7);
    expect(insertedDealStage).toBe("interesado");
    expect(loggedAuditAction).toBe("web_lead_captured");
  });

  it("logs a note on existing contact instead of duplicating when email matches", async () => {
    let createdDeal = false;
    let createdNote = false;

    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("FROM public.contacts c")) {
          return {
            rows: [
              {
                id: 55,
                first_name: "Laura",
                last_name: "Gómez",
                email_jsonb: [{ email: "laura@example.com" }],
                phone_jsonb: [],
              },
            ],
          };
        }
        if (
          sql.includes("SELECT sales_id, custom_values FROM public.contacts")
        ) {
          return { rows: [{ sales_id: 3, custom_values: {} }] };
        }
        if (sql.includes("INSERT INTO public.deals")) {
          createdDeal = true;
        }
        if (sql.includes("INSERT INTO public.contact_notes")) {
          createdNote = true;
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handlePublicLeadRoute(
      new Request("https://app.test/api/public/leads", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({
          first_name: "Laura",
          last_name: "Gómez",
          email: "laura@example.com",
          programa_posgrado: "Doctorado en Educación",
        }),
      }),
      "/public/leads",
      db,
    );

    expect(res?.status).toBe(201);
    const body = (await res?.json()) as {
      duplicate: boolean;
      contactId: number;
    };
    expect(body.duplicate).toBe(true);
    expect(body.contactId).toBe(55);
    expect(createdDeal).toBe(false);
    expect(createdNote).toBe(true);
  });

  it("interpolates and safely escapes HTML in welcome email templates", () => {
    const html = interpolateServerTemplate(
      "<p>Hola {{first_name}}, programa: {{custom.programa_posgrado}}</p>",
      {
        first_name: "Ana <script>",
        last_name: "Pérez",
        email: "ana@example.com",
        custom: { programa_posgrado: "Maestría en Educación" },
      },
      true,
    );
    expect(html).toBe(
      "<p>Hola Ana &lt;script&gt;, programa: Maestría en Educación</p>",
    );
  });
});
