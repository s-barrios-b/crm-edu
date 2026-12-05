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
