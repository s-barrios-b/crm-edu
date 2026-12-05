import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import {
  extractNormalizedContactKeys,
  handleDataRoute,
} from "./routes/dataRoutes.js";

const gestorSale: SessionSale = {
  id: 2,
  user_id: "u-2",
  email: "gestor@cuc.edu.co",
  first_name: "Ana",
  last_name: "Gestora",
  administrator: false,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

describe("Phase 5: Contact deduplication", () => {
  it("normalizes emails and phone digits", () => {
    const keys = extractNormalizedContactKeys(
      [{ email: "  Maria.Perez@CUC.edu.co ", type: "Work" }],
      [
        { number: "+57 (300) 123-4567", type: "Work" },
        { number: "123", type: "Home" },
      ],
    );
    expect(keys.emails).toEqual(["maria.perez@cuc.edu.co"]);
    expect(keys.phones).toEqual(["573001234567"]);
  });

  it("returns 409 with matching contact when creating a duplicate contact", async () => {
    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("FROM public.contacts c")) {
          return {
            rows: [
              {
                id: 99,
                first_name: "María",
                last_name: "Pérez",
                email_jsonb: [{ email: "maria@cuc.edu.co", type: "Work" }],
                phone_jsonb: [],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handleDataRoute(
      new Request("https://app.test/api/data/contacts", {
        method: "POST",
        body: JSON.stringify({
          data: {
            first_name: "María",
            last_name: "Pérez",
            email_jsonb: [{ email: "MARIA@cuc.edu.co", type: "Work" }],
          },
        }),
      }),
      "/data/contacts",
      db,
      gestorSale,
    );

    expect(res?.status).toBe(409);
    const body = (await res!.json()) as any;
    expect(body.code).toBe("duplicate_contact");
    expect(body.duplicate.id).toBe(99);
  });

  it("allows creation when __force is true", async () => {
    const db = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('INSERT INTO public."contacts"')) {
          return { rows: [{ id: 100, first_name: "María" }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handleDataRoute(
      new Request("https://app.test/api/data/contacts", {
        method: "POST",
        body: JSON.stringify({
          data: {
            first_name: "María",
            email_jsonb: [{ email: "maria@cuc.edu.co", type: "Work" }],
            __force: true,
          },
        }),
      }),
      "/data/contacts",
      db,
      gestorSale,
    );
    expect(res?.status).toBe(201);
  });
});
