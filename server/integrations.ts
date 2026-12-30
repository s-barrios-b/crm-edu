import { recordAuditLog } from "./audit.js";
import type { SessionSale } from "./auth.js";
import { jsonResponse } from "./auth.js";
import { getDb } from "./db.js";
import {
  getEmailProvider,
  isEmailConfigured,
  sendEmail,
  type EmailAttachmentInput,
} from "./mailer.js";
import { assertContactWritableBySale } from "./periodGuard.js";
import { sanitizeServerEmailHtml } from "./security.js";

const CAL_API_BASE = "https://api.cal.com/v2";

let cachedCalEventType: { key: string; id: number } | null = null;

interface CalEventTypeItem {
  id?: number;
  slug?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function resolveCalEventTypeId(apiKey: string): Promise<number> {
  const explicitId = Number(process.env.CAL_EVENT_TYPE_ID);
  if (Number.isInteger(explicitId) && explicitId > 0) {
    return explicitId;
  }

  const slug = (process.env.CAL_EVENT_SLUG || "30min").trim();
  const cacheKey = `${apiKey.slice(0, 12)}:${slug}`;
  if (cachedCalEventType && cachedCalEventType.key === cacheKey) {
    return cachedCalEventType.id;
  }

  const res = await fetch(`${CAL_API_BASE}/event-types`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "cal-api-version": "2024-06-14",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Cal.com event-types lookup failed (${res.status}): ${errText}`,
    );
  }

  const payload = (await res.json()) as {
    data?:
      | CalEventTypeItem[]
      | {
          eventTypeGroups?: Array<{
            eventTypes?: CalEventTypeItem[];
          }>;
        };
  };

  let items: CalEventTypeItem[] = [];
  if (Array.isArray(payload.data)) {
    items = payload.data;
  } else if (payload.data && Array.isArray(payload.data.eventTypeGroups)) {
    for (const group of payload.data.eventTypeGroups) {
      if (Array.isArray(group.eventTypes)) {
        items.push(...group.eventTypes);
      }
    }
  }

  const match =
    items.find((et) => et.slug === slug && typeof et.id === "number") ||
    items.find((et) => typeof et.id === "number");

  if (!match || typeof match.id !== "number") {
    throw new Error(
      `No se encontró un tipo de evento en Cal.com (slug buscado: "${slug}").`,
    );
  }

  cachedCalEventType = { key: cacheKey, id: match.id };
  return match.id;
}

function extractSlotStrings(
  payload: unknown,
  targetDate: string,
  timeZone: string,
): string[] {
  const rawSlots: string[] = [];
  const root =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const dataObj =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  const slotsContainer =
    dataObj.slots && typeof dataObj.slots === "object"
      ? (dataObj.slots as Record<string, unknown>)
      : dataObj;

  for (const value of Object.values(slotsContainer)) {
    if (!Array.isArray(value)) continue;
    for (const entry of value) {
      if (typeof entry === "string") {
        rawSlots.push(entry);
      } else if (entry && typeof entry === "object") {
        const rec = entry as Record<string, unknown>;
        const ts = rec.start ?? rec.time;
        if (typeof ts === "string") {
          rawSlots.push(ts);
        }
      }
    }
  }

  // Filter to slots matching targetDate in the user's requested timezone
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const filtered = rawSlots.filter((iso) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return false;
    return formatter.format(parsed) === targetDate;
  });

  return Array.from(new Set(filtered)).sort();
}

export async function handleCalRoute(
  req: Request,
  subpath: string,
  currentSale: SessionSale,
): Promise<Response> {
  const apiKey = process.env.CAL_API_KEY?.trim();
  const username = process.env.CAL_USERNAME?.trim() || "";
  const slug = process.env.CAL_EVENT_SLUG?.trim() || "30min";

  // GET /api/cal/status
  if (subpath === "/status" && req.method === "GET") {
    return jsonResponse({
      calConfigured: Boolean(apiKey),
      emailConfigured: isEmailConfigured(),
      emailProvider: getEmailProvider(),
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      username,
      slug,
      bookingUrl: username ? `https://cal.com/${username}/${slug}` : "",
    });
  }

  if (!apiKey) {
    return jsonResponse(
      {
        message: "CAL_API_KEY no está configurada en las variables de entorno.",
      },
      501,
    );
  }

  // GET /api/cal/slots?date=YYYY-MM-DD&timeZone=America/Bogota
  if (subpath === "/slots" && req.method === "GET") {
    const url = new URL(req.url);
    const date = url.searchParams.get("date")?.trim() || "";
    const timeZone =
      url.searchParams.get("timeZone")?.trim() || "America/Bogota";

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return jsonResponse(
        { message: "El parámetro date debe tener formato YYYY-MM-DD." },
        400,
      );
    }

    const eventTypeId = await resolveCalEventTypeId(apiKey);

    // Query +/- 1 day window in UTC so timezone offsets never clip slots for the chosen local day
    const baseDate = new Date(`${date}T00:00:00Z`);
    const startWindow =
      new Date(baseDate.getTime() - 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 19) + "Z";
    const endWindow =
      new Date(baseDate.getTime() + 48 * 60 * 60 * 1000 - 1000)
        .toISOString()
        .slice(0, 19) + "Z";

    const slotsUrl = new URL(`${CAL_API_BASE}/slots`);
    slotsUrl.searchParams.set("eventTypeId", String(eventTypeId));
    slotsUrl.searchParams.set("start", startWindow);
    slotsUrl.searchParams.set("end", endWindow);
    slotsUrl.searchParams.set("timeZone", timeZone);

    const res = await fetch(slotsUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "cal-api-version": "2024-09-04",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[Cal.com slots error]", res.status, errText);
      return jsonResponse(
        {
          message: "No se pudo consultar la disponibilidad en Cal.com.",
        },
        502,
      );
    }

    const payload = await res.json();
    const slots = extractSlotStrings(payload, date, timeZone);

    return jsonResponse({
      date,
      timeZone,
      eventTypeId,
      slots,
    });
  }

  // POST /api/cal/bookings
  if (subpath === "/bookings" && req.method === "POST") {
    const body = (await req.json()) as {
      contactId?: number | string;
      name?: string;
      email?: string;
      start?: string;
      timeZone?: string;
      notes?: string;
    };

    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const start = body.start?.trim();
    const timeZone = body.timeZone?.trim() || "America/Bogota";
    const notes = body.notes?.trim();

    if (!name || !email || !start) {
      return jsonResponse(
        { message: "Nombre, correo y horario de inicio son obligatorios." },
        400,
      );
    }

    if (body.contactId != null) {
      const blocked = await assertContactWritableBySale(
        getDb(),
        body.contactId,
        currentSale,
      );
      if (blocked) return blocked;
    }

    const eventTypeId = await resolveCalEventTypeId(apiKey);
    const bookingPayload: Record<string, unknown> = {
      eventTypeId,
      start,
      attendee: {
        name,
        email,
        timeZone,
        language: "es",
      },
      metadata: {
        source: "crm-edu",
        createdBySaleId: String(currentSale.id),
      },
    };
    if (notes) {
      bookingPayload.bookingFieldsResponses = { notes };
    }

    const res = await fetch(`${CAL_API_BASE}/bookings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "cal-api-version": "2024-08-13",
      },
      body: JSON.stringify(bookingPayload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[Cal.com booking error]", res.status, errText);
      return jsonResponse(
        {
          message: "No se pudo crear la reserva en Cal.com.",
        },
        502,
      );
    }

    const bookingResponse = (await res.json()) as {
      data?: {
        id?: number;
        uid?: string;
        title?: string;
        start?: string;
        meetingUrl?: string;
        location?: string;
        metadata?: { videoCallUrl?: string };
      };
    };

    const bookingData = bookingResponse.data ?? {};
    const meetingUrl =
      bookingData.meetingUrl ||
      bookingData.metadata?.videoCallUrl ||
      (bookingData.location?.startsWith("http")
        ? bookingData.location
        : undefined);

    let logged = false;
    const contactId = Number(body.contactId);
    if (Number.isInteger(contactId) && contactId > 0) {
      const db = getDb();
      const formattedDate = new Intl.DateTimeFormat("es-CO", {
        timeZone,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(start));

      const noteLines = [
        `📅 Reunión agendada con Cal.com para el ${formattedDate} (${timeZone}).`,
        `Asistente: ${name} <${email}>`,
      ];
      if (meetingUrl) noteLines.push(`Enlace de reunión: ${meetingUrl}`);
      if (notes) noteLines.push(`Notas: ${notes}`);

      await db.query(
        `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
         VALUES ($1, $2, now(), $3, 'warm')`,
        [contactId, noteLines.join("\n"), currentSale.id],
      );

      await db.query(
        `INSERT INTO public.tasks (contact_id, type, text, due_date, sales_id)
         VALUES ($1, 'meeting', $2, $3, $4)`,
        [
          contactId,
          `Reunión Cal.com con ${name}${meetingUrl ? ` (${meetingUrl})` : ""}`,
          start,
          currentSale.id,
        ],
      );
      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType: "contacts",
        entityId: contactId,
        action: "cal_booking",
        changes: { start, email, meetingUrl: meetingUrl ?? null },
      });
      logged = true;
    }

    return jsonResponse(
      {
        ok: true,
        booking: bookingData,
        meetingUrl: meetingUrl ?? null,
        logged,
      },
      201,
    );
  }

  return jsonResponse({ message: "Cal.com route not found" }, 404);
}

export async function handleEmailRoute(
  req: Request,
  subpath: string,
  currentSale: SessionSale,
): Promise<Response> {
  if (subpath === "/send" && req.method === "POST") {
    if (!isEmailConfigured()) {
      return jsonResponse(
        {
          message:
            "No hay proveedor de correo configurado. Define GMAIL_USER + GMAIL_APP_PASSWORD o RESEND_API_KEY.",
        },
        501,
      );
    }

    const body = (await req.json()) as {
      to?: string;
      subject?: string;
      message?: string;
      html?: string;
      signatureHtml?: string;
      attachments?: EmailAttachmentInput[];
      contactId?: number | string;
    };

    const to = body.to?.trim().toLowerCase();
    const subject = body.subject?.trim();
    const message = body.message?.trim();
    const rawHtml =
      (body.html?.trim() ? sanitizeServerEmailHtml(body.html.trim()) : "") ||
      (message
        ? `<div style="font-family: Arial, sans-serif; line-height: 1.6;">${escapeHtml(
            message,
          ).replace(/\n/g, "<br/>")}</div>`
        : "");
    const signatureHtml = body.signatureHtml?.trim()
      ? sanitizeServerEmailHtml(body.signatureHtml.trim())
      : "";
    const html = signatureHtml
      ? `${rawHtml}<hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0;"/><div style="font-family: Arial, sans-serif; font-size: 13px; color: #4b5563;">${signatureHtml}</div>`
      : rawHtml;

    if (!to || !subject || !rawHtml) {
      return jsonResponse(
        { message: "Destinatario, asunto y mensaje son obligatorios." },
        400,
      );
    }

    if (body.contactId != null) {
      const blocked = await assertContactWritableBySale(
        getDb(),
        body.contactId,
        currentSale,
      );
      if (blocked) return blocked;
    }

    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter(
          (a) =>
            a &&
            typeof a.filename === "string" &&
            a.filename.trim().length > 0 &&
            typeof a.contentBase64 === "string" &&
            a.contentBase64.length > 0,
        )
      : [];

    if (attachments.length > 5) {
      return jsonResponse(
        { message: "Máximo 5 archivos adjuntos por correo." },
        400,
      );
    }

    const totalBytes = attachments.reduce(
      (sum, att) => sum + Buffer.from(att.contentBase64, "base64").byteLength,
      0,
    );
    if (totalBytes > 3 * 1024 * 1024) {
      return jsonResponse(
        { message: "El tamaño total de los adjuntos no puede superar 3 MB." },
        400,
      );
    }

    let emailResult: { provider: "gmail" | "resend"; id: string | null };
    try {
      emailResult = await sendEmail({
        to,
        subject,
        html,
        replyTo: currentSale.email,
        attachments,
      });
    } catch (err) {
      console.error("[Email Send Error]", err);
      return jsonResponse(
        {
          message: "No se pudo enviar el correo en este momento.",
        },
        502,
      );
    }

    let logged = false;
    const contactId = Number(body.contactId);
    if (Number.isInteger(contactId) && contactId > 0) {
      const db = getDb();
      const attachmentNames =
        attachments.length > 0
          ? `Adjuntos: ${attachments.map((a) => a.filename).join(", ")}`
          : "";
      const noteText = [
        `✉️ Correo enviado a ${to}`,
        `Asunto: ${subject}`,
        attachmentNames,
        message ? `\n${message}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      await db.query(
        `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
         VALUES ($1, $2, now(), $3, 'warm')`,
        [contactId, noteText, currentSale.id],
      );
      await recordAuditLog(db, {
        salesId: currentSale.id,
        entityType: "contacts",
        entityId: contactId,
        action: "email_sent",
        changes: {
          to,
          subject,
          attachments: attachments.map((a) => a.filename),
        },
      });
      logged = true;
    }

    return jsonResponse({
      ok: true,
      id: emailResult.id,
      provider: emailResult.provider,
      to,
      subject,
      logged,
    });
  }

  // POST /api/email/whatsapp-log — Register a WhatsApp outreach in contact_notes & audit_logs
  if (subpath === "/whatsapp-log" && req.method === "POST") {
    const body = (await req.json()) as {
      contactId?: number | string;
      phone?: string;
      message?: string;
    };
    const contactId = Number(body.contactId);
    const phone = body.phone?.trim() || "";
    const message = body.message?.trim() || "";

    if (!Number.isInteger(contactId) || contactId <= 0 || !message) {
      return jsonResponse(
        { message: "contactId y mensaje son obligatorios." },
        400,
      );
    }

    const db = getDb();
    const blocked = await assertContactWritableBySale(
      db,
      contactId,
      currentSale,
    );
    if (blocked) return blocked;
    const noteText = [
      `💬 WhatsApp enviado${phone ? ` a ${phone}` : ""}`,
      message,
    ].join("\n");

    await db.query(
      `INSERT INTO public.contact_notes (contact_id, text, date, sales_id, status)
       VALUES ($1, $2, now(), $3, 'warm')`,
      [contactId, noteText, currentSale.id],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "contacts",
      entityId: contactId,
      action: "whatsapp_sent",
      changes: { phone, preview: message.slice(0, 140) },
    });

    return jsonResponse({ ok: true }, 201);
  }

  return jsonResponse({ message: "Email route not found" }, 404);
}
