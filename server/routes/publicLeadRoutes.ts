import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse } from "../auth.js";
import { isEmailConfigured, sendEmail } from "../mailer.js";
import { findDuplicateContact } from "./dataRoutes.js";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const rateLimitBuckets = new Map<string, number[]>();

const DEFAULT_NIVELES = [
  "Pregrado",
  "Especialización",
  "Maestría",
  "Doctorado",
];

const DEFAULT_PROGRAMAS = ["Maestría en Educación", "Doctorado en Educación"];

const DEFAULT_MODALIDADES = ["Presencial", "Virtual", "Híbrida"];

const DEFAULT_COHORTES = ["2026-2", "2027-1"];

export function resetPublicLeadRateLimitForTests(): void {
  rateLimitBuckets.clear();
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string, nowMs = Date.now()): boolean {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(ip, recent);
    return true;
  }
  recent.push(nowMs);
  rateLimitBuckets.set(ip, recent);
  return false;
}

function normalizeDealCategory(nivel: string): string {
  const lowered = nivel
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (lowered.includes("doctor")) return "doctorado";
  if (lowered.includes("maestr")) return "maestria";
  if (lowered.includes("especializ")) return "especializacion";
  if (lowered.includes("continua")) return "educacion-continua";
  return "otro";
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function interpolateServerTemplate(
  template: string,
  values: {
    first_name: string;
    last_name: string;
    email: string;
    custom: Record<string, string>;
  },
  escapeValues = false,
): string {
  const fmt = (raw: string) => (escapeValues ? escapeHtmlText(raw) : raw);
  const fullName = [values.first_name, values.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();

  const standardMap: Record<string, string> = {
    first_name: fmt(values.first_name),
    last_name: fmt(values.last_name),
    full_name: fmt(fullName),
    email: fmt(values.email),
    company: "Universidad de la Costa",
    title: "",
  };

  return template.replace(
    /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g,
    (match, key: string) => {
      if (key in standardMap) return standardMap[key];
      if (key.startsWith("custom.")) {
        const customKey = key.slice(7);
        return fmt(values.custom[customKey] ?? "");
      }
      return match;
    },
  );
}

/**
 * Selects the next active gestor using fair round-robin:
 * fewest contacts assigned in the last 30 days, breaking ties by oldest
 * last-assigned contact (NULLS FIRST) and then lowest sales.id.
 */
export async function pickRoundRobinSale(db: Pool): Promise<{
  id: number;
  first_name: string;
  last_name: string;
  email: string;
} | null> {
  const { rows } = await db.query<{
    id: number;
    first_name: string;
    last_name: string;
    email: string;
  }>(
    `SELECT
       s.id,
       s.first_name,
       s.last_name,
       s.email,
       count(c.id) FILTER (
         WHERE c.first_seen >= now() - interval '30 days'
       )::int AS recent_leads,
       max(c.first_seen) AS last_assigned_at
     FROM public.sales s
     LEFT JOIN public.contacts c ON c.sales_id = s.id
     WHERE s.disabled = false
     GROUP BY s.id
     ORDER BY recent_leads ASC, last_assigned_at ASC NULLS FIRST, s.id ASC
     LIMIT 1`,
  );
  return rows[0] ?? null;
}

export async function handlePublicLeadRoute(
  req: Request,
  apiPath: string,
  db: Pool,
): Promise<Response | null> {
  if (!apiPath.startsWith("/public/")) {
    return null;
  }

  // GET /api/public/lead-options — Public dropdown choices synced from custom_fields & open periods
  if (apiPath === "/public/lead-options" && req.method === "GET") {
    const [{ rows }, { rows: periodRows }] = await Promise.all([
      db.query<{
        key: string;
        options_json: string[] | null;
      }>(
        `SELECT key, options_json
         FROM public.custom_fields
         WHERE active = true
           AND key IN ('nivel_posgrado', 'programa_posgrado', 'modalidad')`,
      ),
      db
        .query<{ code: string }>(
          `SELECT code
           FROM public.periods
           WHERE status = 'open'
           ORDER BY is_default DESC, code DESC`,
        )
        .catch(() => ({ rows: [] as Array<{ code: string }> })),
    ]);
    const byKey = new Map(
      rows.map((r) => [
        r.key,
        Array.isArray(r.options_json) ? r.options_json.filter(Boolean) : [],
      ]),
    );
    const openCohortes = periodRows.map((p) => p.code).filter(Boolean);
    return jsonResponse({
      data: {
        niveles: byKey.get("nivel_posgrado")?.length
          ? byKey.get("nivel_posgrado")
          : DEFAULT_NIVELES,
        programas: byKey.get("programa_posgrado")?.length
          ? byKey.get("programa_posgrado")
          : DEFAULT_PROGRAMAS,
        modalidades: byKey.get("modalidad")?.length
          ? byKey.get("modalidad")
          : DEFAULT_MODALIDADES,
        cohortes: openCohortes.length ? openCohortes : DEFAULT_COHORTES,
      },
    });
  }

  // POST /api/public/leads — Public Web-to-Lead capture with deduplication + round-robin
  if (apiPath === "/public/leads" && req.method === "POST") {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return jsonResponse(
        {
          message:
            "Has enviado demasiadas solicitudes recientemente. Intenta de nuevo en unos minutos.",
        },
        429,
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      first_name?: string;
      last_name?: string;
      email?: string;
      phone?: string;
      nivel_posgrado?: string;
      programa_posgrado?: string;
      modalidad?: string;
      cohorte?: string;
      notes?: string;
      website?: string; // honeypot
    };

    // Silent drop for spam bots filling the hidden honeypot field
    if (body.website && body.website.trim().length > 0) {
      return jsonResponse({ ok: true, ignored: true }, 200);
    }

    const firstName = body.first_name?.trim() || "";
    const lastName = body.last_name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const phone = body.phone?.trim() || "";
    const nivelPosgrado = body.nivel_posgrado?.trim() || "";
    const programaPosgrado = body.programa_posgrado?.trim() || "";
    const modalidad = body.modalidad?.trim() || "";
    const cohorte = body.cohorte?.trim() || "";
    const notes = body.notes?.trim() || "";

    if (!firstName || !lastName || !email) {
      return jsonResponse(
        { message: "Nombre, apellido y correo electrónico son obligatorios." },
        400,
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(
        { message: "Ingresa un correo electrónico válido." },
        400,
      );
    }

    const emailJsonb = [{ email, type: "Other" }];
    const phoneJsonb = phone ? [{ number: phone, type: "Other" }] : [];

    const customValues: Record<string, string> = {
      canal_captacion: "Web institucional",
      ...(nivelPosgrado ? { nivel_posgrado: nivelPosgrado } : {}),
      ...(programaPosgrado ? { programa_posgrado: programaPosgrado } : {}),
      ...(modalidad ? { modalidad } : {}),
      ...(cohorte ? { cohorte } : {}),
    };

    const noteLines = [
      "🌐 Solicitud recibida desde formulario web (/interesado)",
      programaPosgrado ? `Programa: ${programaPosgrado}` : "",
      nivelPosgrado ? `Nivel: ${nivelPosgrado}` : "",
      modalidad ? `Modalidad: ${modalidad}` : "",
      cohorte ? `Cohorte: ${cohorte}` : "",
      phone ? `Teléfono: ${phone}` : "",
      notes ? `Comentarios: ${notes}` : "",
    ].filter(Boolean);

    const duplicate = await findDuplicateContact(db, emailJsonb, phoneJsonb);
    let contactId: number;
    let dealId: number | null = null;
    let assignedSalesId: number | null = null;
    let assignedSalesEmail: string | undefined;

    if (duplicate) {
      contactId = Number(duplicate.id);
      const { rows: existingMeta } = await db.query<{
        sales_id: number | null;
        custom_values: Record<string, unknown> | null;
      }>(
        `SELECT sales_id, custom_values FROM public.contacts WHERE id = $1 LIMIT 1`,
        [contactId],
      );

      assignedSalesId = existingMeta[0]?.sales_id ?? null;
      if (assignedSalesId == null) {
        const rrSale = await pickRoundRobinSale(db);
        assignedSalesId = rrSale?.id ?? null;
        assignedSalesEmail = rrSale?.email;
      }

      const mergedCustom = {
        ...customValues,
        ...(existingMeta[0]?.custom_values ?? {}),
      };

      await db.query(
        `UPDATE public.contacts
         SET last_seen = now(),
             sales_id = COALESCE(sales_id, $1),
             custom_values = $2::jsonb
         WHERE id = $3`,
        [assignedSalesId, JSON.stringify(mergedCustom), contactId],
      );

      await db.query(
        `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
         VALUES ($1, $2, now(), $3, 'warm')`,
        [
          contactId,
          `[Contacto existente — nuevo interés]\n${noteLines.join("\n")}`,
          assignedSalesId,
        ],
      );

      await recordAuditLog(db, {
        salesId: assignedSalesId,
        entityType: "contacts",
        entityId: contactId,
        action: "web_lead_captured",
        changes: {
          duplicate: true,
          email,
          programa_posgrado: programaPosgrado || null,
          cohorte: cohorte || null,
        },
      });
    } else {
      const rrSale = await pickRoundRobinSale(db);
      assignedSalesId = rrSale?.id ?? null;
      assignedSalesEmail = rrSale?.email;

      const { rows: insertedContacts } = await db.query<{ id: number }>(
        `INSERT INTO public.contacts
           (first_name, last_name, email_jsonb, phone_jsonb, status, first_seen, last_seen, sales_id, custom_values)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, 'warm', now(), now(), $5, $6::jsonb)
         RETURNING id`,
        [
          firstName,
          lastName,
          JSON.stringify(emailJsonb),
          JSON.stringify(phoneJsonb),
          assignedSalesId,
          JSON.stringify(customValues),
        ],
      );
      contactId = Number(insertedContacts[0].id);

      const dealName = `${programaPosgrado || "Posgrado CUC"} — ${firstName} ${lastName}`;
      const dealCategory = normalizeDealCategory(
        programaPosgrado || nivelPosgrado,
      );
      const dealCustom = {
        ...(programaPosgrado ? { programa_negocio: programaPosgrado } : {}),
        ...(cohorte ? { cohorte_negocio: cohorte } : {}),
      };

      const { rows: insertedDeals } = await db.query<{ id: number }>(
        `INSERT INTO public.deals
           (name, contact_ids, categories, stage, description, sales_id, custom_values)
         VALUES ($1, $2::bigint[], $3::text[], 'interesado', $4, $5, $6::jsonb)
         RETURNING id`,
        [
          dealName,
          [contactId],
          [dealCategory],
          noteLines.join("\n"),
          assignedSalesId,
          JSON.stringify(dealCustom),
        ],
      );
      dealId = insertedDeals[0]?.id ? Number(insertedDeals[0].id) : null;

      await db.query(
        `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
         VALUES ($1, $2, now(), $3, 'warm')`,
        [contactId, noteLines.join("\n"), assignedSalesId],
      );

      await recordAuditLog(db, {
        salesId: assignedSalesId,
        entityType: "contacts",
        entityId: contactId,
        action: "web_lead_captured",
        changes: {
          duplicate: false,
          deal_id: dealId,
          assigned_sales_id: assignedSalesId,
          email,
          programa_posgrado: programaPosgrado || null,
          cohorte: cohorte || null,
        },
      });
    }

    // Best-effort automatic welcome email
    let welcomeEmailSent = false;
    if (isEmailConfigured()) {
      try {
        const { rows: tplRows } = await db.query<{
          subject: string;
          body_html: string;
        }>(
          `SELECT subject, body_html
           FROM public.email_templates
           WHERE is_shared = true
             AND (name = 'Bienvenida Posgrados CUC' OR stage = 'interesado')
           ORDER BY (name = 'Bienvenida Posgrados CUC') DESC, id ASC
           LIMIT 1`,
        );

        const templateSubject =
          tplRows[0]?.subject ||
          "Gracias por tu interés en Posgrados - Universidad de la Costa";
        const templateBody =
          tplRows[0]?.body_html ||
          "<p>Hola {{first_name}},</p><p>Hemos recibido tu solicitud de información sobre {{custom.programa_posgrado}}. Pronto un asesor de Posgrados CUC se pondrá en contacto contigo.</p><p>Cordial saludo,</p>";

        const templateVars = {
          first_name: firstName,
          last_name: lastName,
          email,
          custom: {
            nivel_posgrado: nivelPosgrado || "Posgrado",
            programa_posgrado:
              programaPosgrado || "nuestros programas de posgrado",
            modalidad: modalidad || "Por definir",
            cohorte: cohorte || "Próxima cohorte",
          },
        };

        await sendEmail({
          to: email,
          subject: interpolateServerTemplate(
            templateSubject,
            templateVars,
            false,
          ),
          html: interpolateServerTemplate(templateBody, templateVars, true),
          replyTo: assignedSalesEmail,
        });
        welcomeEmailSent = true;
      } catch (mailErr) {
        console.warn("[Web-to-Lead Welcome Email Error]", mailErr);
      }
    }

    return jsonResponse(
      {
        ok: true,
        contactId,
        dealId,
        duplicate: Boolean(duplicate),
        assignedSalesId,
        welcomeEmailSent,
      },
      201,
    );
  }

  return null;
}
