import type { Pool } from "@neondatabase/serverless";
import { describe, expect, it, vi } from "vitest";
import type { SessionSale } from "./auth.js";
import {
  BASE_CHECKLIST_ITEMS,
  handleChecklistRoute,
} from "./routes/checklistRoutes.js";

const gestorSale: SessionSale = {
  id: 4,
  user_id: "u-4",
  email: "gestor@cuc.edu.co",
  first_name: "Luis",
  last_name: "Gestor",
  administrator: false,
  disabled: false,
  avatar: null,
  secondary_emails: [],
};

describe("Applicant Document Checklist (/api/checklist)", () => {
  it("merges base postgraduate items with saved rows and calculates progress %", async () => {
    const db = {
      query: vi.fn(async () => ({
        rows: [
          {
            id: 1,
            contact_id: 12,
            item_key: "hoja_vida",
            label: "Hoja de vida actualizada",
            completed: true,
            attachment_key: "attachments/cv.pdf",
            attachment_title: "cv.pdf",
            updated_by: 4,
            updated_at: "2026-12-05T10:00:00Z",
          },
          {
            id: 2,
            contact_id: 12,
            item_key: "diploma_pregrado",
            label: "Diploma o acta de grado de pregrado",
            completed: true,
            attachment_key: null,
            attachment_title: null,
            updated_by: 4,
            updated_at: "2026-12-05T10:05:00Z",
          },
        ],
      })),
    } as unknown as Pool;

    const url = new URL("https://app.test/api/checklist?contactId=12");
    const res = await handleChecklistRoute(
      new Request(url, { method: "GET" }),
      url,
      "/checklist",
      db,
      gestorSale,
    );

    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      data: {
        items: Array<{
          item_key: string;
          completed: boolean;
          attachment_url: string | null;
        }>;
        completedCount: number;
        totalCount: number;
        progressPercent: number;
      };
    };
    expect(body.data.totalCount).toBe(BASE_CHECKLIST_ITEMS.length);
    expect(body.data.completedCount).toBe(2);
    expect(body.data.progressPercent).toBe(33);
    expect(body.data.items[0].attachment_url).toBe(
      "/api/storage/attachments/cv.pdf",
    );
  });

  it("toggles an item, saves attachment metadata, and logs checklist_updated audit", async () => {
    let auditAction: unknown = null;
    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes("INSERT INTO public.audit_logs")) {
          auditAction = params?.[3];
          return { rows: [] };
        }
        if (sql.includes("WHERE contact_id = $1 AND item_key = $2")) {
          return { rows: [] };
        }
        if (sql.includes("ORDER BY id ASC")) {
          return {
            rows: [
              {
                id: 9,
                contact_id: 12,
                item_key: "documento_identidad",
                label: "Documento de identidad",
                completed: true,
                attachment_key: "attachments/cedula.pdf",
                attachment_title: "cedula.pdf",
                updated_by: 4,
                updated_at: "2026-12-05T11:00:00Z",
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const url = new URL("https://app.test/api/checklist/toggle");
    const res = await handleChecklistRoute(
      new Request(url, {
        method: "POST",
        body: JSON.stringify({
          contactId: 12,
          itemKey: "documento_identidad",
          completed: true,
          attachmentKey: "attachments/cedula.pdf",
          attachmentTitle: "cedula.pdf",
        }),
      }),
      url,
      "/checklist/toggle",
      db,
      gestorSale,
    );

    expect(res?.status).toBe(200);
    expect(auditAction).toBe("checklist_updated");
    const body = (await res?.json()) as {
      data: { completedCount: number; progressPercent: number };
    };
    expect(body.data.completedCount).toBe(1);
    expect(body.data.progressPercent).toBe(17);
  });
});
