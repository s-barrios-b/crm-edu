import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import { handleDataRoute } from "./routes/dataRoutes.js";
import { handleDeletionRequestsRoute } from "./routes/deletionRequestsRoutes.js";
import { handleUsersRoute } from "./routes/usersRoutes.js";

const gestorSale: SessionSale = {
  id: 2,
  user_id: "u-gestor",
  email: "gestor@cuc.edu.co",
  first_name: "Ana",
  last_name: "Gestora",
  administrator: false,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

const adminSale: SessionSale = {
  ...gestorSale,
  id: 1,
  user_id: "u-admin",
  email: "admin@cuc.edu.co",
  administrator: true,
};

function makeFakeDb(handler: (sql: string, params?: unknown[]) => unknown[]) {
  return {
    query: vi.fn(async (sql: string, params?: unknown[]) => ({
      rows: handler(sql, params),
    })),
  } as unknown as Pool;
}

describe("Phase 2: Roles, Gestor password creation & Deletion Requests", () => {
  it("blocks Gestor from direct DELETE and configuration updates with 403", async () => {
    const db = makeFakeDb(() => []);
    const delRes = await handleDataRoute(
      new Request("https://app.test/api/data/contacts/42", {
        method: "DELETE",
      }),
      "/data/contacts/42",
      db,
      gestorSale,
    );
    expect(delRes?.status).toBe(403);

    const bulkRes = await handleDataRoute(
      new Request("https://app.test/api/data/contacts", {
        method: "DELETE",
        body: JSON.stringify({ ids: [1, 2] }),
      }),
      "/data/contacts",
      db,
      gestorSale,
    );
    expect(bulkRes?.status).toBe(403);

    const cfgRes = await handleDataRoute(
      new Request("https://app.test/api/data/configuration/1", {
        method: "PATCH",
        body: JSON.stringify({ data: { config: {} } }),
      }),
      "/data/configuration/1",
      db,
      gestorSale,
    );
    expect(cfgRes?.status).toBe(403);
  });

  it("requires password (>= 6 chars) when Admin creates a Gestor", async () => {
    const db = makeFakeDb(() => []);
    const url = new URL("https://app.test/api/users");
    const res = await handleUsersRoute(
      new Request(url.toString(), {
        method: "POST",
        body: JSON.stringify({
          first_name: "Luis",
          last_name: "Asesor",
          email: "luis@cuc.edu.co",
          password: "123",
        }),
      }),
      url,
      "/users",
      db,
      adminSale,
    );
    expect(res?.status).toBe(400);
  });

  it("allows Gestor to create a deletion request and blocks Gestor from listing/approving requests", async () => {
    const db = makeFakeDb((sql) => {
      if (sql.includes("SELECT id FROM public.deletion_requests")) return [];
      if (sql.includes("INSERT INTO public.deletion_requests")) {
        return [
          { id: 10, entity_type: "contacts", entity_id: 55, status: "pending" },
        ];
      }
      return [];
    });

    const createUrl = new URL("https://app.test/api/deletion-requests");
    const createRes = await handleDeletionRequestsRoute(
      new Request(createUrl.toString(), {
        method: "POST",
        body: JSON.stringify({
          entity_type: "contacts",
          entity_id: 55,
          entity_label: "Juan Pérez",
          reason: "Contacto duplicado",
        }),
      }),
      createUrl,
      "/deletion-requests",
      db,
      gestorSale,
    );
    expect(createRes?.status).toBe(201);

    const listRes = await handleDeletionRequestsRoute(
      new Request(createUrl.toString(), { method: "GET" }),
      createUrl,
      "/deletion-requests",
      db,
      gestorSale,
    );
    expect(listRes?.status).toBe(403);

    const approveUrl = new URL(
      "https://app.test/api/deletion-requests/10/approve",
    );
    const approveRes = await handleDeletionRequestsRoute(
      new Request(approveUrl.toString(), { method: "POST" }),
      approveUrl,
      "/deletion-requests/10/approve",
      db,
      gestorSale,
    );
    expect(approveRes?.status).toBe(403);
  });

  it("excludes records with pending deletion requests in list queries", async () => {
    const executedSql: string[] = [];
    const db = makeFakeDb((sql) => {
      executedSql.push(sql);
      if (sql.includes("count(*)")) return [{ total: 0 }];
      return [];
    });

    const res = await handleDataRoute(
      new Request("https://app.test/api/data/contacts_summary/list", {
        method: "POST",
        body: JSON.stringify({ pagination: { page: 1, perPage: 10 } }),
      }),
      "/data/contacts_summary/list",
      db,
      gestorSale,
    );
    expect(res?.status).toBe(200);
    expect(
      executedSql.some((s) =>
        s.includes("NOT EXISTS (SELECT 1 FROM public.deletion_requests dr"),
      ),
    ).toBe(true);
  });
});
