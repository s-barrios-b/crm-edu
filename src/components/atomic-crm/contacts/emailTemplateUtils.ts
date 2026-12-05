import type { Contact } from "../types";

export function interpolateEmailTemplate(
  template: string,
  contact?: Partial<Contact> | null,
): string {
  if (!template) return "";
  if (!contact) return template;

  const firstName = contact.first_name?.trim() || "";
  const lastName = contact.last_name?.trim() || "";
  const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();
  const primaryEmail = contact.email_jsonb?.[0]?.email?.trim() || "";
  const company = contact.company_name?.trim() || "";
  const title = contact.title?.trim() || "";
  const customValues = contact.custom_values ?? {};

  const standardMap: Record<string, string> = {
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    email: primaryEmail,
    company,
    title,
  };

  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    if (key in standardMap) {
      return standardMap[key];
    }
    if (key.startsWith("custom.")) {
      const customKey = key.slice(7);
      const val = customValues[customKey];
      if (val === undefined || val === null) return "";
      return typeof val === "boolean" ? (val ? "Sí" : "No") : String(val);
    }
    return match;
  });
}

export function buildEmailTableHtml(
  rows: number,
  cols: number,
  includeHeader = true,
): string {
  const safeRows = Math.max(1, Math.min(10, Math.floor(rows)));
  const safeCols = Math.max(1, Math.min(8, Math.floor(cols)));

  const headerHtml = includeHeader
    ? `<thead><tr style="background-color:#f3f4f6;">${Array.from(
        { length: safeCols },
        (_, c) =>
          `<th style="border:1px solid #d1d5db;padding:8px;text-align:left;">Columna ${c + 1}</th>`,
      ).join("")}</tr></thead>`
    : "";

  const bodyRowCount = includeHeader ? Math.max(1, safeRows - 1) : safeRows;
  const bodyHtml = `<tbody>${Array.from(
    { length: bodyRowCount },
    () =>
      `<tr>${Array.from(
        { length: safeCols },
        () => `<td style="border:1px solid #d1d5db;padding:8px;">&nbsp;</td>`,
      ).join("")}</tr>`,
  ).join("")}</tbody>`;

  return `<table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:14px;">${headerHtml}${bodyHtml}</table><p><br/></p>`;
}
