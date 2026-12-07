export const READABLE_RESOURCES = {
  companies: [
    "id",
    "created_at",
    "name",
    "sector",
    "size",
    "linkedin_url",
    "website",
    "phone_number",
    "address",
    "zipcode",
    "city",
    "state_abbr",
    "sales_id",
    "context_links",
    "country",
    "description",
    "revenue",
    "tax_identifier",
    "logo",
  ],
  companies_summary: [
    "id",
    "created_at",
    "name",
    "sector",
    "size",
    "linkedin_url",
    "website",
    "phone_number",
    "address",
    "zipcode",
    "city",
    "state_abbr",
    "sales_id",
    "context_links",
    "country",
    "description",
    "revenue",
    "tax_identifier",
    "logo",
    "nb_deals",
    "nb_contacts",
  ],
  contacts: [
    "id",
    "first_name",
    "last_name",
    "gender",
    "title",
    "background",
    "avatar",
    "first_seen",
    "last_seen",
    "has_newsletter",
    "status",
    "tags",
    "company_id",
    "sales_id",
    "linkedin_url",
    "email_jsonb",
    "phone_jsonb",
    "custom_values",
    "address",
  ],
  contacts_summary: [
    "id",
    "first_name",
    "last_name",
    "gender",
    "title",
    "background",
    "avatar",
    "first_seen",
    "last_seen",
    "has_newsletter",
    "status",
    "tags",
    "company_id",
    "sales_id",
    "linkedin_url",
    "email_jsonb",
    "phone_jsonb",
    "email_fts",
    "phone_fts",
    "company_name",
    "nb_tasks",
    "custom_values",
    "latest_deal_id",
    "latest_deal_stage",
    "latest_deal_name",
    "latest_deal_period",
    "latest_deal_program",
    "last_modified_at",
    "last_modified_by_name",
    "nb_deals",
    "address",
  ],
  contact_notes: [
    "id",
    "contact_id",
    "text",
    "date",
    "sales_id",
    "status",
    "attachments",
  ],
  deals: [
    "id",
    "name",
    "company_id",
    "contact_ids",
    "categories",
    "stage",
    "description",
    "amount",
    "created_at",
    "updated_at",
    "archived_at",
    "expected_closing_date",
    "sales_id",
    "index",
    "period",
    "custom_values",
  ],
  deal_notes: [
    "id",
    "deal_id",
    "type",
    "text",
    "date",
    "sales_id",
    "attachments",
  ],
  sales: [
    "id",
    "first_name",
    "last_name",
    "email",
    "administrator",
    "user_id",
    "avatar",
    "disabled",
    "secondary_emails",
  ],
  tags: ["id", "name", "color"],
  tasks: [
    "id",
    "contact_id",
    "type",
    "text",
    "due_date",
    "done_date",
    "sales_id",
    "created_at",
  ],
  activity_log: [
    "id",
    "type",
    "date",
    "company_id",
    "sales_id",
    "company",
    "contact",
    "deal",
    "contact_note",
    "deal_note",
  ],
  configuration: ["id", "config"],
  favicons_excluded_domains: ["id", "domain"],
} as const;

export type ReadableResource = keyof typeof READABLE_RESOURCES;

export const WRITABLE_RESOURCES = new Set<string>([
  "companies",
  "contacts",
  "contact_notes",
  "deals",
  "deal_notes",
  "sales",
  "tags",
  "tasks",
  "configuration",
  "favicons_excluded_domains",
]);

export const RESOURCES_WITH_SALES_ID = new Set<string>([
  "companies",
  "contacts",
  "contact_notes",
  "deals",
  "deal_notes",
  "tasks",
]);

const JSONB_COLUMNS = new Set<string>([
  "context_links",
  "logo",
  "avatar",
  "email_jsonb",
  "phone_jsonb",
  "secondary_emails",
  "custom_values",
  "config",
]);

const JSONB_ARRAY_COLUMNS = new Set<string>(["attachments"]);

export function isReadableResource(name: string): name is ReadableResource {
  return Object.prototype.hasOwnProperty.call(READABLE_RESOURCES, name);
}

export function getAllowedColumns(
  resource: ReadableResource,
): readonly string[] {
  return READABLE_RESOURCES[resource];
}

export function assertColumn(
  resource: ReadableResource,
  column: string,
): string {
  const allowed = READABLE_RESOURCES[resource] as readonly string[];
  if (!allowed.includes(column)) {
    throw new Error(`Invalid column "${column}" for resource "${resource}"`);
  }
  return `"${column}"`;
}

export function selectColumnsSql(resource: ReadableResource): string {
  return READABLE_RESOURCES[resource].map((col) => `"${col}"`).join(", ");
}

/**
 * Parse PostgREST array literal like `{1,2}` or `{"a","b"}` into JS array
 */
export function parsePgArrayInput(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [value];
  const trimmed = value.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    const items: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === '"' && inner[i - 1] !== "\\") {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        items.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    items.push(current);
    return items.map((item) => {
      const unescaped = item.replace(/\\"/g, '"').trim();
      return /^-?\d+$/.test(unescaped) ? Number(unescaped) : unescaped;
    });
  }
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((part) => {
      const clean = part.trim().replace(/^"|"$/g, "");
      return /^-?\d+$/.test(clean) ? Number(clean) : clean;
    });
  }
  return [value];
}

function buildSingleCondition(
  resource: ReadableResource,
  rawKey: string,
  value: unknown,
  params: unknown[],
): string | null {
  if (value === undefined) return null;

  if (rawKey === "@or" && typeof value === "object" && value !== null) {
    const subConditions: string[] = [];
    for (const [subKey, subVal] of Object.entries(
      value as Record<string, unknown>,
    )) {
      const cond = buildSingleCondition(resource, subKey, subVal, params);
      if (cond) subConditions.push(cond);
    }
    if (subConditions.length === 0) return null;
    return `(${subConditions.join(" OR ")})`;
  }

  const atIndex = rawKey.indexOf("@");
  const column = atIndex >= 0 ? rawKey.slice(0, atIndex) : rawKey;
  const operator = atIndex >= 0 ? rawKey.slice(atIndex + 1) : "eq";

  const colSql = assertColumn(resource, column);

  switch (operator) {
    case "eq": {
      if (value === null) return `${colSql} IS NULL`;
      if (Array.isArray(value)) {
        params.push(value);
        return `${colSql} = ANY($${params.length})`;
      }
      params.push(value);
      return `${colSql} = $${params.length}`;
    }
    case "neq": {
      if (value === null) return `${colSql} IS NOT NULL`;
      params.push(value);
      return `${colSql} <> $${params.length}`;
    }
    case "lt":
      params.push(value);
      return `${colSql} < $${params.length}`;
    case "lte":
      params.push(value);
      return `${colSql} <= $${params.length}`;
    case "gt":
      params.push(value);
      return `${colSql} > $${params.length}`;
    case "gte":
      params.push(value);
      return `${colSql} >= $${params.length}`;
    case "ilike": {
      const str = String(value);
      const pattern = str.includes("%") ? str : `%${str}%`;
      params.push(pattern);
      return `${colSql}::text ILIKE $${params.length}`;
    }
    case "is": {
      if (value === null || value === "null") return `${colSql} IS NULL`;
      if (value === true || value === "true") return `${colSql} IS TRUE`;
      if (value === false || value === "false") return `${colSql} IS FALSE`;
      return `${colSql} IS NULL`;
    }
    case "not.is": {
      if (value === null || value === "null") return `${colSql} IS NOT NULL`;
      if (value === true || value === "true") return `${colSql} IS NOT TRUE`;
      if (value === false || value === "false") return `${colSql} IS NOT FALSE`;
      return `${colSql} IS NOT NULL`;
    }
    case "in": {
      const arr = parsePgArrayInput(value);
      if (arr.length === 0) return "FALSE";
      params.push(arr);
      return `${colSql} = ANY($${params.length})`;
    }
    case "cs": {
      if (JSONB_COLUMNS.has(column)) {
        params.push(typeof value === "string" ? value : JSON.stringify(value));
        return `${colSql} @> $${params.length}::jsonb`;
      }
      const arr = parsePgArrayInput(value);
      params.push(arr);
      return `${colSql} @> $${params.length}`;
    }
    case "ov": {
      const arr = parsePgArrayInput(value);
      if (arr.length === 0) return "FALSE";
      params.push(arr);
      return `${colSql} && $${params.length}`;
    }
    default:
      throw new Error(`Unsupported filter operator "@${operator}"`);
  }
}

export function buildWhereClause(
  resource: ReadableResource,
  filter: Record<string, unknown> | undefined,
  params: unknown[],
): string {
  if (!filter || Object.keys(filter).length === 0) {
    return "";
  }
  const conditions: string[] = [];
  for (const [key, value] of Object.entries(filter)) {
    const cond = buildSingleCondition(resource, key, value, params);
    if (cond) conditions.push(cond);
  }
  return conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
}

export function buildOrderByClause(
  resource: ReadableResource,
  sort?: { field?: string; order?: string },
): string {
  const allowed = READABLE_RESOURCES[resource] as readonly string[];
  const field =
    sort?.field && allowed.includes(sort.field) ? sort.field : allowed[0];
  const order = sort?.order?.toUpperCase() === "DESC" ? "DESC" : "ASC";
  return `ORDER BY "${field}" ${order} NULLS LAST`;
}

export function formatColumnValue(column: string, value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (JSONB_COLUMNS.has(column)) {
    return typeof value === "string" ? value : JSON.stringify(value);
  }
  if (JSONB_ARRAY_COLUMNS.has(column) && Array.isArray(value)) {
    return value.map((item) =>
      typeof item === "string" ? item : JSON.stringify(item),
    );
  }
  return value;
}

export function buildInsertQuery(
  resource: ReadableResource,
  data: Record<string, unknown>,
): { text: string; values: unknown[] } {
  const allowed = READABLE_RESOURCES[resource] as readonly string[];
  const cols: string[] = [];
  const placeholders: string[] = [];
  const values: unknown[] = [];

  for (const [key, rawVal] of Object.entries(data)) {
    if (key === "id" && (rawVal === undefined || rawVal === null)) continue;
    if (!allowed.includes(key) || rawVal === undefined) continue;
    cols.push(`"${key}"`);
    values.push(formatColumnValue(key, rawVal));
    const cast = JSONB_COLUMNS.has(key)
      ? "::jsonb"
      : JSONB_ARRAY_COLUMNS.has(key)
        ? "::jsonb[]"
        : "";
    placeholders.push(`$${values.length}${cast}`);
  }

  const returning = selectColumnsSql(resource);
  const text =
    cols.length > 0
      ? `INSERT INTO public."${resource}" (${cols.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING ${returning}`
      : `INSERT INTO public."${resource}" DEFAULT VALUES RETURNING ${returning}`;

  return { text, values };
}

export function buildUpdateQuery(
  resource: ReadableResource,
  id: string | number,
  data: Record<string, unknown>,
): { text: string; values: unknown[] } {
  const allowed = READABLE_RESOURCES[resource] as readonly string[];
  const sets: string[] = [];
  const values: unknown[] = [];

  for (const [key, rawVal] of Object.entries(data)) {
    if (key === "id" || !allowed.includes(key) || rawVal === undefined) {
      continue;
    }
    values.push(formatColumnValue(key, rawVal));
    const cast = JSONB_COLUMNS.has(key)
      ? "::jsonb"
      : JSONB_ARRAY_COLUMNS.has(key)
        ? "::jsonb[]"
        : "";
    sets.push(`"${key}" = $${values.length}${cast}`);
  }

  const returning = selectColumnsSql(resource);
  if (sets.length === 0) {
    return {
      text: `SELECT ${returning} FROM public."${resource}" WHERE "id" = $1`,
      values: [id],
    };
  }

  values.push(id);
  return {
    text: `UPDATE public."${resource}" SET ${sets.join(", ")} WHERE "id" = $${values.length} RETURNING ${returning}`,
    values,
  };
}

export function buildUpdateManyQuery(
  resource: ReadableResource,
  ids: (string | number)[],
  data: Record<string, unknown>,
): { text: string; values: unknown[] } {
  const allowed = READABLE_RESOURCES[resource] as readonly string[];
  const sets: string[] = [];
  const values: unknown[] = [];

  for (const [key, rawVal] of Object.entries(data)) {
    if (key === "id" || !allowed.includes(key) || rawVal === undefined) {
      continue;
    }
    values.push(formatColumnValue(key, rawVal));
    const cast = JSONB_COLUMNS.has(key)
      ? "::jsonb"
      : JSONB_ARRAY_COLUMNS.has(key)
        ? "::jsonb[]"
        : "";
    sets.push(`"${key}" = $${values.length}${cast}`);
  }

  if (sets.length === 0) {
    return {
      text: `SELECT "id" FROM public."${resource}" WHERE "id" = ANY($1)`,
      values: [ids],
    };
  }

  values.push(ids);
  return {
    text: `UPDATE public."${resource}" SET ${sets.join(", ")} WHERE "id" = ANY($${values.length}) RETURNING "id"`,
    values,
  };
}
