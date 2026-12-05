import { describe, expect, it } from "vitest";
import { isTransientDbError } from "./db.js";
import {
  buildInsertQuery,
  buildOrderByClause,
  buildUpdateManyQuery,
  buildUpdateQuery,
  buildWhereClause,
  parsePgArrayInput,
} from "./queryBuilder.js";

describe("server/queryBuilder", () => {
  it("parses PostgREST array literals and lists", () => {
    expect(parsePgArrayInput("{1,2,3}")).toEqual([1, 2, 3]);
    expect(parsePgArrayInput('{"Maestría","Doctorado"}')).toEqual([
      "Maestría",
      "Doctorado",
    ]);
    expect(parsePgArrayInput("(10,20)")).toEqual([10, 20]);
    expect(parsePgArrayInput([4, 5])).toEqual([4, 5]);
  });

  it("builds parameterized WHERE clauses for all Atomic CRM operators", () => {
    const params: unknown[] = [];
    const where = buildWhereClause(
      "contacts_summary",
      {
        status: "warm",
        "last_seen@gte": "2026-01-01T00:00:00Z",
        "tags@cs": "{1,2}",
        "nb_tasks@gt": 0,
        "company_id@not.is": null,
        "@or": {
          "first_name@ilike": "ana",
          "email_fts@ilike": "cuc.edu.co",
        },
      },
      params,
    );

    expect(where).toBe(
      `WHERE "status" = $1 AND "last_seen" >= $2 AND "tags" @> $3 AND "nb_tasks" > $4 AND "company_id" IS NOT NULL AND ("first_name"::text ILIKE $5 OR "email_fts"::text ILIKE $6)`,
    );
    expect(params).toEqual([
      "warm",
      "2026-01-01T00:00:00Z",
      [1, 2],
      0,
      "%ana%",
      "%cuc.edu.co%",
    ]);
  });

  it("rejects unknown columns to prevent SQL injection", () => {
    const params: unknown[] = [];
    expect(() =>
      buildWhereClause(
        "contacts",
        { "1=1; DROP TABLE contacts--": "x" },
        params,
      ),
    ).toThrow(/Invalid column/);
  });

  it("builds ORDER BY with NULLS LAST and safe fallback", () => {
    expect(
      buildOrderByClause("contacts_summary", {
        field: "last_seen",
        order: "DESC",
      }),
    ).toBe(`ORDER BY "last_seen" DESC NULLS LAST`);

    expect(
      buildOrderByClause("contacts_summary", {
        field: "nonexistent_col; DROP TABLE",
        order: "ASC",
      }),
    ).toBe(`ORDER BY "id" ASC NULLS LAST`);
  });

  it("builds parameterized INSERT and UPDATE queries with jsonb casts", () => {
    const ins = buildInsertQuery("contacts", {
      first_name: "María",
      email_jsonb: [{ email: "maria@cuc.edu.co", type: "Work" }],
      unknown_field: "ignored",
    });
    expect(ins.text).toContain(
      `INSERT INTO public."contacts" ("first_name", "email_jsonb") VALUES ($1, $2::jsonb) RETURNING`,
    );
    expect(ins.values).toEqual([
      "María",
      JSON.stringify([{ email: "maria@cuc.edu.co", type: "Work" }]),
    ]);

    const upd = buildUpdateQuery("deals", 42, {
      stage: "won",
      amount: 5000,
    });
    expect(upd.text).toContain(
      `UPDATE public."deals" SET "stage" = $1, "amount" = $2 WHERE "id" = $3 RETURNING`,
    );
    expect(upd.values).toEqual(["won", 5000, 42]);
  });

  it("builds a single batched UPDATE query for updateMany", () => {
    const batch = buildUpdateManyQuery("tasks", [10, 11, 12], {
      done_date: "2026-12-04T12:00:00Z",
    });
    expect(batch.text).toBe(
      `UPDATE public."tasks" SET "done_date" = $1 WHERE "id" = ANY($2) RETURNING "id"`,
    );
    expect(batch.values).toEqual(["2026-12-04T12:00:00Z", [10, 11, 12]]);
  });

  it("detects transient Neon/PostgreSQL connection errors", () => {
    expect(isTransientDbError({ code: "57P01" })).toBe(true);
    expect(isTransientDbError({ code: "53300" })).toBe(true);
    expect(
      isTransientDbError(new Error("Connection terminated unexpectedly")),
    ).toBe(true);
    expect(isTransientDbError({ code: "23505" })).toBe(false);
    expect(isTransientDbError(new Error("syntax error"))).toBe(false);
  });
});
