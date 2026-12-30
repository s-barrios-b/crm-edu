import nodemailer from "nodemailer";

export interface EmailAttachmentInput {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: EmailAttachmentInput[];
}

export interface SendEmailResult {
  provider: "gmail" | "resend";
  id: string | null;
}

export function getEmailProvider(): "gmail" | "resend" | null {
  if (
    process.env.GMAIL_USER?.trim() &&
    process.env.GMAIL_APP_PASSWORD?.trim()
  ) {
    return "gmail";
  }
  if (process.env.RESEND_API_KEY?.trim()) {
    return "resend";
  }
  return null;
}

export function isEmailConfigured(): boolean {
  return getEmailProvider() !== null;
}

export async function sendEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "").trim();

  if (gmailUser && gmailPass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    const fromName = process.env.EMAIL_FROM_NAME?.trim() || "CRM Edu";
    const info = await transporter.sendMail({
      from: `${fromName} <${gmailUser}>`,
      to: input.to,
      subject: input.subject,
      html: input.html,
      replyTo: input.replyTo || gmailUser,
      ...(input.attachments?.length
        ? {
            attachments: input.attachments.map((att) => ({
              filename: att.filename,
              content: Buffer.from(att.contentBase64, "base64"),
              contentType: att.contentType,
            })),
          }
        : {}),
    });

    return {
      provider: "gmail",
      id: info.messageId ?? null,
    };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const emailFrom =
      process.env.EMAIL_FROM?.trim() || "CRM Edu <onboarding@resend.dev>";

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        ...(input.attachments?.length
          ? {
              attachments: input.attachments.map((att) => ({
                filename: att.filename,
                content: att.contentBase64,
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as { id?: string };
    return {
      provider: "resend",
      id: data.id ?? null,
    };
  }

  throw new Error(
    "No hay proveedor de correo configurado (configura GMAIL_USER + GMAIL_APP_PASSWORD o RESEND_API_KEY).",
  );
}
