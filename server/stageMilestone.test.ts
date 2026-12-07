import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import { handleDataRoute } from "./routes/dataRoutes.js";
import { parseStageMilestone } from "../src/components/atomic-crm/misc/stageMilestoneUtils.js";

const gestorSale: SessionSale = {
  id: 3,
  user_id: "u-3",
  email: "gestor@cuc.edu.co",
  first_name: "Carlos",
  last_name: "Asesor",
  administrator: false,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

describe("Funnel stage-change milestone logging & parsing", () => {
  it("creates highlighted contact_notes, deal_notes, and audit_logs when a deal changes stage", async () => {
    const contactNotesInserted: Array<{ contactId: unknown; text: unknown }> =
      [];
    const dealNotesInserted: Array<{ dealId: unknown; text: unknown }> = [];
    const auditActions: Array<{ entityType: unknown; action: unknown }> = [];

    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (
          sql.includes(
            "SELECT id, name, stage, contact_ids FROM public.deals WHERE id = $1",
          )
        ) {
          return {
            rows: [
              {
                id: 42,
                name: "Maestría en Ingeniería — Laura Gómez",
                stage: "interesado",
                contact_ids: [101],
              },
            ],
          };
        }
        if (sql.includes('UPDATE public."deals"')) {
          return {
            rows: [
              {
                id: 42,
                name: "Maestría en Ingeniería — Laura Gómez",
                stage: "entrevista",
                contact_ids: [101],
              },
            ],
          };
        }
        if (sql.includes("INSERT INTO public.contact_notes")) {
          contactNotesInserted.push({
            contactId: params?.[0],
            text: params?.[1],
          });
          return { rows: [] };
        }
        if (sql.includes("INSERT INTO public.deal_notes")) {
          dealNotesInserted.push({ dealId: params?.[0], text: params?.[1] });
          return { rows: [] };
        }
        if (sql.includes("INSERT INTO public.audit_logs")) {
          auditActions.push({
            entityType: params?.[1],
            action: params?.[3],
          });
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const res = await handleDataRoute(
      new Request("https://app.test/api/data/deals/42", {
        method: "PATCH",
        body: JSON.stringify({ data: { stage: "entrevista" } }),
      }),
      "/data/deals/42",
      db,
      gestorSale,
    );

    expect(res?.status).toBe(200);
    expect(contactNotesInserted).toHaveLength(1);
    expect(contactNotesInserted[0].contactId).toBe(101);
    expect(String(contactNotesInserted[0].text)).toBe(
      "🎯 [CAMBIO DE ETAPA] Maestría en Ingeniería — Laura Gómez | Interesado → Entrevista / Cita",
    );
    expect(dealNotesInserted).toHaveLength(1);
    expect(auditActions).toContainEqual({
      entityType: "contacts",
      action: "stage_changed",
    });
    expect(auditActions).toContainEqual({
      entityType: "deals",
      action: "stage_changed",
    });
  });

  it("parses stage-change and new-deal milestones and ignores regular notes", () => {
    const parsedChange = parseStageMilestone(
      "🎯 [CAMBIO DE ETAPA] Maestría en Educación — Ana | Interesado → Matriculado",
    );
    expect(parsedChange).toEqual({
      kind: "stage_change",
      dealName: "Maestría en Educación — Ana",
      fromLabel: "Interesado",
      toLabel: "Matriculado",
    });

    const parsedNew = parseStageMilestone(
      "🎯 [NUEVO PROCESO] Doctorado en Educación — Luis | Etapa inicial: Postulado / Documentación",
    );
    expect(parsedNew).toEqual({
      kind: "new_deal",
      dealName: "Doctorado en Educación — Luis",
      toLabel: "Postulado / Documentación",
    });

    const parsedLegacy = parseStageMilestone(
      "🎯 [NUEVA POSTULACIÓN] Doctorado en Ingeniería — Luis | Etapa inicial: Postulado / Documentación",
    );
    expect(parsedLegacy).toEqual({
      kind: "new_deal",
      dealName: "Doctorado en Ingeniería — Luis",
      toLabel: "Postulado / Documentación",
    });

    expect(parseStageMilestone("Llamada de seguimiento normal")).toBeNull();
  });
});
