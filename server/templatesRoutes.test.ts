import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import { handleTemplatesRoute } from "./routes/templatesRoutes.js";
import {
  buildEmailTableHtml,
  interpolateEmailTemplate,
} from "../src/components/atomic-crm/contacts/emailTemplateUtils.js";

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

describe("Phase 6: Email templates & dynamic placeholders", () => {
  it("interpolates standard and custom contact variables", () => {
    const out = interpolateEmailTemplate(
      "Hola {{first_name}} {{last_name}}, bienvenido a {{custom.programa_posgrado}} ({{custom.cohorte}}) - {{company}}",
      {
        first_name: "Carlos",
        last_name: "Ruiz",
        company_name: "CUC",
        custom_values: {
          programa_posgrado: "Maestría en Ingeniería",
          cohorte: "2026-2",
        },
      },
    );
    expect(out).toBe(
      "Hola Carlos Ruiz, bienvenido a Maestría en Ingeniería (2026-2) - CUC",
    );
  });

  it("forces personal scope when Gestor creates a template and blocks deleting shared templates", async () => {
    let insertedShared: unknown = null;
    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes("INSERT INTO public.email_templates")) {
          insertedShared = params?.[4];
          return { rows: [{ id: 1, name: "Mi plantilla", is_shared: false }] };
        }
        if (
          sql.includes(
            "SELECT id, created_by, is_shared FROM public.email_templates",
          )
        ) {
          return { rows: [{ id: 10, created_by: 1, is_shared: true }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const createRes = await handleTemplatesRoute(
      new Request("https://app.test/api/email-templates", {
        method: "POST",
        body: JSON.stringify({
          name: "Mi plantilla",
          subject: "Hola {{first_name}}",
          body_html: "<p>Mensaje</p>",
          is_shared: true,
        }),
      }),
      "/email-templates",
      db,
      gestorSale,
    );
    expect(createRes?.status).toBe(201);
    expect(insertedShared).toBe(false);

    const delRes = await handleTemplatesRoute(
      new Request("https://app.test/api/email-templates/10", {
        method: "DELETE",
      }),
      "/email-templates/10",
      db,
      gestorSale,
    );
    expect(delRes?.status).toBe(403);
  });

  it("persists stage association and generates valid email-safe HTML tables", async () => {
    let insertedStage: unknown = null;
    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes("INSERT INTO public.email_templates")) {
          insertedStage = params?.[5];
          return {
            rows: [
              {
                id: 2,
                name: "Invitación Entrevista",
                stage: insertedStage,
                is_shared: false,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const tableHtml = buildEmailTableHtml(3, 2, true);
    expect(tableHtml).toContain("<table");
    expect(tableHtml).toContain("<thead>");
    expect(tableHtml).toContain("Columna 1");
    expect(tableHtml).toContain("Columna 2");
    expect(tableHtml).toContain("<tbody>");

    const res = await handleTemplatesRoute(
      new Request("https://app.test/api/email-templates", {
        method: "POST",
        body: JSON.stringify({
          name: "Invitación Entrevista",
          stage: "entrevista",
          subject: "Entrevista {{first_name}}",
          body_html: `<p>Hola</p>${tableHtml}`,
        }),
      }),
      "/email-templates",
      db,
      gestorSale,
    );
    expect(res?.status).toBe(201);
    expect(insertedStage).toBe("entrevista");
  });
});
