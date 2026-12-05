import { timingSafeEqual } from "node:crypto";
import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse } from "../auth.js";
import { isEmailConfigured, sendEmail } from "../mailer.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAuthorizedCronRequest(
  req: Request,
  expectedSecret: string,
): boolean {
  const authHeader = req.headers.get("authorization") || "";
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;
  const provided = authHeader.slice(prefix.length).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

interface ActiveSaleRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
}

interface OverdueTaskRow {
  id: number;
  contact_id: number;
  sales_id: number;
  text: string | null;
  type: string | null;
  due_date: string;
  contact_name: string;
}

interface StaleContactRow {
  id: number;
  sales_id: number;
  contact_name: string;
  last_activity: string | null;
  days_inactive: number;
  programa: string | null;
}

export function buildSlaSummaryHtml(params: {
  saleName: string;
  overdueTasks: OverdueTaskRow[];
  staleContacts: StaleContactRow[];
  appBaseUrl?: string;
}): string {
  const { saleName, overdueTasks, staleContacts, appBaseUrl } = params;
  const baseUrl = appBaseUrl?.replace(/\/+$/, "") || "";

  const formatDate = (iso: string | null) => {
    if (!iso) return "Sin fecha";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("es-CO", {
      dateStyle: "medium",
      timeZone: "America/Bogota",
    }).format(d);
  };

  const contactLink = (id: number, name: string) => {
    const safeName = escapeHtml(name || `Contacto #${id}`);
    if (!baseUrl) return safeName;
    return `<a href="${baseUrl}/#/contacts/${id}/show" style="color:#0b5ed7;text-decoration:underline;">${safeName}</a>`;
  };

  const tasksSection =
    overdueTasks.length > 0
      ? `<h3 style="margin:18px 0 8px;font-size:15px;color:#991b1b;">Tareas vencidas (${overdueTasks.length})</h3>
         <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
           <thead>
             <tr style="background-color:#fef2f2;">
               <th style="border:1px solid #fecaca;padding:8px;text-align:left;">Contacto</th>
               <th style="border:1px solid #fecaca;padding:8px;text-align:left;">Tarea</th>
               <th style="border:1px solid #fecaca;padding:8px;text-align:left;">Vencimiento</th>
             </tr>
           </thead>
           <tbody>
             ${overdueTasks
               .slice(0, 25)
               .map(
                 (t) => `<tr>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${contactLink(t.contact_id, t.contact_name)}</td>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${escapeHtml(t.text || t.type || "Seguimiento")}</td>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${escapeHtml(formatDate(t.due_date))}</td>
                 </tr>`,
               )
               .join("")}
           </tbody>
         </table>`
      : "";

  const contactsSection =
    staleContacts.length > 0
      ? `<h3 style="margin:18px 0 8px;font-size:15px;color:#92400e;">Contactos sin seguimiento (&gt; 5 días) (${staleContacts.length})</h3>
         <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
           <thead>
             <tr style="background-color:#fffbeb;">
               <th style="border:1px solid #fde68a;padding:8px;text-align:left;">Contacto</th>
               <th style="border:1px solid #fde68a;padding:8px;text-align:left;">Programa</th>
               <th style="border:1px solid #fde68a;padding:8px;text-align:left;">Días sin actividad</th>
             </tr>
           </thead>
           <tbody>
             ${staleContacts
               .slice(0, 25)
               .map(
                 (c) => `<tr>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${contactLink(c.id, c.contact_name)}</td>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${escapeHtml(c.programa || "Sin definir")}</td>
                   <td style="border:1px solid #e5e7eb;padding:8px;">${c.days_inactive} días</td>
                 </tr>`,
               )
               .join("")}
           </tbody>
         </table>`
      : "";

  return `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#1f2937;max-width:680px;">
    <h2 style="margin:0 0 8px;font-size:18px;color:#111827;">Resumen diario de alertas SLA — Posgrados CUC</h2>
    <p style="margin:0 0 12px;">Hola ${escapeHtml(saleName)}, este es tu resumen diario de pendientes prioritarios:</p>
    ${tasksSection}
    ${contactsSection}
    <p style="font-size:12px;color:#6b7280;margin-top:20px;">Este correo se genera automáticamente de lunes a viernes a las 8:00 a. m. (hora Colombia) desde CRM Posgrados CUC.</p>
  </div>`;
}

export async function handleCronRoute(
  req: Request,
  apiPath: string,
  db: Pool,
): Promise<Response | null> {
  if (!apiPath.startsWith("/cron/")) {
    return null;
  }

  if (apiPath === "/cron/sla-alerts" && req.method === "GET") {
    const expectedSecret = process.env.CRON_SECRET?.trim();
    if (!expectedSecret) {
      return jsonResponse(
        { message: "CRON_SECRET no está configurado en el servidor." },
        501,
      );
    }

    if (!isAuthorizedCronRequest(req, expectedSecret)) {
      return jsonResponse({ message: "Unauthorized" }, 401);
    }

    if (!isEmailConfigured()) {
      return jsonResponse({
        ok: true,
        skipped: true,
        reason: "email_not_configured",
        notifiedSales: 0,
      });
    }

    const [salesRes, overdueRes, staleRes] = await Promise.all([
      db.query<ActiveSaleRow>(
        `SELECT id, first_name, last_name, email
         FROM public.sales
         WHERE disabled = false
         ORDER BY id ASC`,
      ),
      db.query<OverdueTaskRow>(
        `SELECT
           t.id,
           t.contact_id,
           COALESCE(t.sales_id, c.sales_id) AS sales_id,
           t.text,
           t.type,
           t.due_date,
           trim(concat_ws(' ', c.first_name, c.last_name)) AS contact_name
         FROM public.tasks t
         JOIN public.contacts c ON c.id = t.contact_id
         WHERE t.done_date IS NULL
           AND t.due_date < now()
           AND COALESCE(t.sales_id, c.sales_id) IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM public.deletion_requests dr
             WHERE dr.entity_type = 'contacts' AND dr.entity_id = c.id AND dr.status = 'pending'
           )
         ORDER BY t.due_date ASC`,
      ),
      db.query<StaleContactRow>(
        `SELECT
           c.id,
           c.sales_id,
           trim(concat_ws(' ', c.first_name, c.last_name)) AS contact_name,
           COALESCE(c.last_seen, c.first_seen) AS last_activity,
           GREATEST(0, floor(extract(epoch from (now() - COALESCE(c.last_seen, c.first_seen))) / 86400))::int AS days_inactive,
           c.custom_values->>'programa_posgrado' AS programa
         FROM public.contacts c
         WHERE c.sales_id IS NOT NULL
           AND COALESCE(c.last_seen, c.first_seen) < now() - interval '5 days'
           AND NOT EXISTS (
             SELECT 1 FROM public.deletion_requests dr
             WHERE dr.entity_type = 'contacts' AND dr.entity_id = c.id AND dr.status = 'pending'
           )
           AND NOT (
             EXISTS (
               SELECT 1 FROM public.deals d
               WHERE d.contact_ids @> ARRAY[c.id]
                 AND d.archived_at IS NULL
                 AND d.stage IN ('matriculado', 'perdido')
             )
             AND NOT EXISTS (
               SELECT 1 FROM public.deals d
               WHERE d.contact_ids @> ARRAY[c.id]
                 AND d.archived_at IS NULL
                 AND d.stage NOT IN ('matriculado', 'perdido')
             )
           )
         ORDER BY COALESCE(c.last_seen, c.first_seen) ASC`,
      ),
    ]);

    const tasksBySale = new Map<number, OverdueTaskRow[]>();
    for (const row of overdueRes.rows) {
      const sid = Number(row.sales_id);
      if (!tasksBySale.has(sid)) tasksBySale.set(sid, []);
      tasksBySale.get(sid)!.push(row);
    }

    const staleBySale = new Map<number, StaleContactRow[]>();
    for (const row of staleRes.rows) {
      const sid = Number(row.sales_id);
      if (!staleBySale.has(sid)) staleBySale.set(sid, []);
      staleBySale.get(sid)!.push(row);
    }

    const appBaseUrl =
      process.env.APP_BASE_URL?.trim() ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : undefined);

    let notifiedSales = 0;
    let skippedSales = 0;
    const errors: Array<{ salesId: number; error: string }> = [];

    for (const sale of salesRes.rows) {
      const sid = Number(sale.id);
      const overdueTasks = tasksBySale.get(sid) ?? [];
      const staleContacts = staleBySale.get(sid) ?? [];

      if (overdueTasks.length === 0 && staleContacts.length === 0) {
        skippedSales += 1;
        continue;
      }

      const saleName =
        [sale.first_name, sale.last_name].filter(Boolean).join(" ").trim() ||
        sale.email;
      const html = buildSlaSummaryHtml({
        saleName,
        overdueTasks,
        staleContacts,
        appBaseUrl,
      });

      const subject = `Alertas SLA CRM: ${overdueTasks.length} tarea(s) vencida(s) y ${staleContacts.length} contacto(s) sin seguimiento`;

      try {
        await sendEmail({
          to: sale.email,
          subject,
          html,
        });
        await recordAuditLog(db, {
          salesId: sid,
          entityType: "sales",
          entityId: sid,
          action: "sla_alert_sent",
          changes: {
            overdue_tasks: overdueTasks.length,
            stale_contacts: staleContacts.length,
          },
        });
        notifiedSales += 1;
      } catch (err) {
        errors.push({
          salesId: sid,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return jsonResponse({
      ok: true,
      notifiedSales,
      skippedSales,
      overdueTasksCount: overdueRes.rows.length,
      staleContactsCount: staleRes.rows.length,
      errors,
    });
  }

  return null;
}
