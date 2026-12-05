import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import { handleReportsRoute } from "./routes/reportsRoutes.js";

const adminSale: SessionSale = {
  id: 1,
  user_id: "u-1",
  email: "admin@cuc.edu.co",
  first_name: "Admin",
  last_name: "CUC",
  administrator: true,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

const gestorSale: SessionSale = {
  ...adminSale,
  id: 2,
  administrator: false,
};

function makeFakeDb(handler: (sql: string) => unknown[]) {
  return {
    query: vi.fn(async (sql: string) => ({ rows: handler(sql) })),
  } as unknown as Pool;
}

describe("Phase 3: Custom fields & Consolidated metrics report", () => {
  it("blocks Gestor from creating or deleting custom fields", async () => {
    const db = makeFakeDb(() => []);
    const url = new URL("https://app.test/api/custom-fields");
    const res = await handleReportsRoute(
      new Request(url.toString(), {
        method: "POST",
        body: JSON.stringify({ label: "Beca", entity_type: "contact" }),
      }),
      url,
      "/custom-fields",
      db,
      gestorSale,
    );
    expect(res?.status).toBe(403);
  });

  it("prevents deleting base custom fields even for Admin", async () => {
    const db = makeFakeDb(() => [
      { id: 1, is_base: true, key: "nivel_posgrado" },
    ]);
    const url = new URL("https://app.test/api/custom-fields/1");
    const res = await handleReportsRoute(
      new Request(url.toString(), { method: "DELETE" }),
      url,
      "/custom-fields/1",
      db,
      adminSale,
    );
    expect(res?.status).toBe(400);
  });

  it("aggregates totals, conversion rate, byStage, bySales, and custom metrics", async () => {
    const db = makeFakeDb((sql) => {
      if (sql.includes("FROM public.custom_fields")) {
        return [
          {
            id: 1,
            key: "nivel_posgrado",
            label: "Nivel de posgrado",
            entity_type: "contact",
            field_type: "select",
            options_json: ["Maestría", "Doctorado"],
            is_base: true,
            is_metric: true,
            active: true,
          },
        ];
      }
      if (sql.includes("FROM public.contacts c")) {
        return [
          {
            id: 10,
            sales_id: 1,
            custom_values: { nivel_posgrado: "Maestría" },
          },
          {
            id: 11,
            sales_id: 1,
            custom_values: { nivel_posgrado: "Doctorado" },
          },
          {
            id: 12,
            sales_id: 2,
            custom_values: { nivel_posgrado: "Maestría" },
          },
        ];
      }
      if (sql.includes("FROM public.deals d")) {
        return [
          {
            id: 20,
            stage: "matriculado",
            amount: 15000000,
            sales_id: 1,
            custom_values: {},
          },
          {
            id: 21,
            stage: "interesado",
            amount: 12000000,
            sales_id: 2,
            custom_values: {},
          },
        ];
      }
      if (sql.includes("FROM public.sales")) {
        return [
          {
            id: 1,
            first_name: "Admin",
            last_name: "CUC",
            email: "admin@cuc.edu.co",
          },
          {
            id: 2,
            first_name: "Ana",
            last_name: "Gestora",
            email: "ana@cuc.edu.co",
          },
        ];
      }
      return [];
    });

    const url = new URL("https://app.test/api/reports/summary");
    const res = await handleReportsRoute(
      new Request(url.toString(), { method: "GET" }),
      url,
      "/reports/summary",
      db,
      adminSale,
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.data.totals.contactsCount).toBe(3);
    expect(body.data.totals.dealsCount).toBe(2);
    expect(body.data.totals.matriculadosCount).toBe(1);
    expect(body.data.totals.conversionRate).toBe(50);
    expect(body.data.customMetrics[0].breakdown).toEqual([
      { value: "Maestría", count: 2 },
      { value: "Doctorado", count: 1 },
    ]);
  });
});
