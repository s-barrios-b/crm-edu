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

  it("aggregates totals, conversion rate, byStage, bySales, and custom metrics via SQL", async () => {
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
          {
            id: 2,
            key: "puntaje_entrevista",
            label: "Puntaje entrevista",
            entity_type: "deal",
            field_type: "number",
            options_json: [],
            is_base: false,
            is_metric: true,
            active: true,
          },
        ];
      }
      if (
        sql.includes("FROM public.contacts c") &&
        sql.includes("jsonb_each")
      ) {
        return [
          {
            field_key: "nivel_posgrado",
            raw_val: "Maestría",
            val_type: "string",
            cnt: 2,
          },
          {
            field_key: "nivel_posgrado",
            raw_val: "Doctorado",
            val_type: "string",
            cnt: 1,
          },
        ];
      }
      if (sql.includes("FROM public.deals d") && sql.includes("jsonb_each")) {
        return [
          {
            field_key: "puntaje_entrevista",
            raw_val: "90",
            val_type: "number",
            cnt: 1,
          },
          {
            field_key: "puntaje_entrevista",
            raw_val: "80",
            val_type: "number",
            cnt: 1,
          },
        ];
      }
      if (
        sql.includes("FROM public.contacts c") &&
        sql.includes("GROUP BY c.sales_id")
      ) {
        return [
          { sales_id: 1, contacts_count: 2 },
          { sales_id: 2, contacts_count: 1 },
        ];
      }
      if (
        sql.includes("FROM public.deals d") &&
        sql.includes("GROUP BY d.stage")
      ) {
        return [
          { stage: "matriculado", count: 1, total_amount: 15000000 },
          { stage: "interesado", count: 1, total_amount: 12000000 },
        ];
      }
      if (
        sql.includes("FROM public.deals d") &&
        sql.includes("GROUP BY d.sales_id")
      ) {
        return [
          { sales_id: 1, deals_count: 1, matriculados_count: 1 },
          { sales_id: 2, deals_count: 1, matriculados_count: 0 },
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
    expect(body.data.totals).toEqual({
      contactsCount: 3,
      dealsCount: 2,
      matriculadosCount: 1,
      conversionRate: 50,
      totalAmount: 27000000,
      wonAmount: 15000000,
    });
    expect(body.data.byStage).toEqual([
      { stage: "matriculado", count: 1, total_amount: 15000000 },
      { stage: "interesado", count: 1, total_amount: 12000000 },
    ]);
    expect(body.data.bySales).toEqual([
      {
        sales_id: 1,
        sales_name: "Admin CUC",
        contacts_count: 2,
        deals_count: 1,
        matriculados_count: 1,
      },
      {
        sales_id: 2,
        sales_name: "Ana Gestora",
        contacts_count: 1,
        deals_count: 1,
        matriculados_count: 0,
      },
    ]);
    expect(body.data.customMetrics[0].breakdown).toEqual([
      { value: "Maestría", count: 2 },
      { value: "Doctorado", count: 1 },
    ]);
    expect(body.data.customMetrics[1]).toMatchObject({
      key: "puntaje_entrevista",
      count: 2,
      sum: 170,
      avg: 85,
    });
  });
});
