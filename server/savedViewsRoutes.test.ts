import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import { handleSavedViewsRoute } from "./routes/savedViewsRoutes.js";

const gestorSale: SessionSale = {
  id: 5,
  user_id: "u-5",
  email: "gestor@cuc.edu.co",
  first_name: "Marta",
  last_name: "Gestora",
  administrator: false,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

const adminSale: SessionSale = {
  ...gestorSale,
  id: 1,
  administrator: true,
};

describe("Saved Views (/api/saved-views)", () => {
  it("forces personal scope for Gestor and blocks deleting shared views", async () => {
    let insertedShared: unknown = null;
    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes("INSERT INTO public.saved_views")) {
          insertedShared = params?.[4];
          return {
            rows: [
              {
                id: 3,
                name: "Maestrías Virtual",
                entity_type: "reports",
                filters_json: { fieldKey: "modalidad", fieldValue: "Virtual" },
                created_by: 5,
                is_shared: false,
              },
            ],
          };
        }
        if (
          sql.includes(
            "SELECT id, created_by, is_shared, name FROM public.saved_views",
          )
        ) {
          return {
            rows: [
              { id: 10, created_by: 1, is_shared: true, name: "Global Admin" },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const createUrl = new URL("https://app.test/api/saved-views");
    const createRes = await handleSavedViewsRoute(
      new Request(createUrl, {
        method: "POST",
        body: JSON.stringify({
          name: "Maestrías Virtual",
          filters_json: { fieldKey: "modalidad", fieldValue: "Virtual" },
          is_shared: true,
        }),
      }),
      createUrl,
      "/saved-views",
      db,
      gestorSale,
    );
    expect(createRes?.status).toBe(201);
    expect(insertedShared).toBe(false);

    const delUrl = new URL("https://app.test/api/saved-views/10");
    const delRes = await handleSavedViewsRoute(
      new Request(delUrl, { method: "DELETE" }),
      delUrl,
      "/saved-views/10",
      db,
      gestorSale,
    );
    expect(delRes?.status).toBe(403);

    const adminDelRes = await handleSavedViewsRoute(
      new Request(delUrl, { method: "DELETE" }),
      delUrl,
      "/saved-views/10",
      db,
      adminSale,
    );
    expect(adminDelRes?.status).toBe(200);
  });
});
