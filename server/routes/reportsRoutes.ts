import type { Pool } from "@neondatabase/serverless";
import { recordAuditLog } from "../audit.js";
import { jsonResponse, type SessionSale } from "../auth.js";

const VALID_ENTITY_TYPES = new Set(["contact", "deal"]);
const VALID_FIELD_TYPES = new Set([
  "text",
  "number",
  "select",
  "boolean",
  "date",
]);

function sanitizeFieldKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

export async function handleReportsRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  // ---------------------------------------------------------------------------
  // Custom Fields CRUD (/api/custom-fields)
  // ---------------------------------------------------------------------------
  if (apiPath === "/custom-fields" && req.method === "GET") {
    const entityType = url.searchParams.get("entityType")?.trim();
    const includeInactive =
      currentSale.administrator &&
      url.searchParams.get("includeInactive") === "true";

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (entityType && VALID_ENTITY_TYPES.has(entityType)) {
      params.push(entityType);
      conditions.push(`entity_type = $${params.length}`);
    }
    if (!includeInactive) {
      conditions.push(`active = true`);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await db.query(
      `SELECT id, key, label, entity_type, field_type, options_json, is_base, is_metric, active, created_at
       FROM public.custom_fields
       ${whereSql}
       ORDER BY is_base DESC, id ASC`,
      params,
    );
    return jsonResponse({ data: rows });
  }

  if (apiPath === "/custom-fields" && req.method === "POST") {
    if (!currentSale.administrator) {
      return jsonResponse(
        { message: "Solo el administrador puede crear variables." },
        403,
      );
    }

    const body = (await req.json()) as {
      key?: string;
      label?: string;
      entity_type?: string;
      field_type?: string;
      options_json?: string[];
      is_metric?: boolean;
    };

    const label = body.label?.trim();
    const key = sanitizeFieldKey(body.key?.trim() || label || "");
    const entityType = body.entity_type?.trim() || "contact";
    const fieldType = body.field_type?.trim() || "text";
    const options = Array.isArray(body.options_json)
      ? body.options_json.map((o) => String(o).trim()).filter(Boolean)
      : [];

    if (!label || !key || !/^[a-z][a-z0-9_]*$/.test(key)) {
      return jsonResponse(
        {
          message:
            "Nombre y clave válidos son obligatorios (la clave debe iniciar con letra).",
        },
        400,
      );
    }
    if (!VALID_ENTITY_TYPES.has(entityType)) {
      return jsonResponse(
        { message: "entity_type debe ser 'contact' o 'deal'." },
        400,
      );
    }
    if (!VALID_FIELD_TYPES.has(fieldType)) {
      return jsonResponse({ message: "Tipo de campo no soportado." }, 400);
    }

    const { rows: dup } = await db.query<{ id: number }>(
      `SELECT id FROM public.custom_fields WHERE key = $1 LIMIT 1`,
      [key],
    );
    if (dup[0]) {
      return jsonResponse(
        { message: `Ya existe una variable con la clave "${key}".` },
        409,
      );
    }

    const { rows } = await db.query(
      `INSERT INTO public.custom_fields (key, label, entity_type, field_type, options_json, is_base, is_metric, active)
       VALUES ($1, $2, $3, $4, $5::jsonb, false, $6, true)
       RETURNING *`,
      [
        key,
        label,
        entityType,
        fieldType,
        JSON.stringify(options),
        body.is_metric !== false,
      ],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "custom_fields",
      entityId: rows[0].id,
      action: "create",
      changes: { key, label, entity_type: entityType, field_type: fieldType },
    });

    return jsonResponse({ data: rows[0] }, 201);
  }

  const cfIdMatch = apiPath.match(/^\/custom-fields\/(\d+)$/);
  if (cfIdMatch && req.method === "PATCH") {
    if (!currentSale.administrator) {
      return jsonResponse(
        { message: "Solo el administrador puede editar variables." },
        403,
      );
    }
    const id = Number(cfIdMatch[1]);
    const body = (await req.json()) as {
      label?: string;
      options_json?: string[];
      is_metric?: boolean;
      active?: boolean;
    };

    const { rows: existing } = await db.query<{
      id: number;
      label: string;
      options_json: string[];
      is_metric: boolean;
      active: boolean;
    }>(`SELECT * FROM public.custom_fields WHERE id = $1 LIMIT 1`, [id]);

    if (!existing[0]) {
      return jsonResponse({ message: "Variable no encontrada." }, 404);
    }

    const nextLabel = body.label?.trim() || existing[0].label;
    const nextOptions = Array.isArray(body.options_json)
      ? body.options_json.map((o) => String(o).trim()).filter(Boolean)
      : existing[0].options_json;
    const nextMetric =
      body.is_metric !== undefined
        ? Boolean(body.is_metric)
        : existing[0].is_metric;
    const nextActive =
      body.active !== undefined ? Boolean(body.active) : existing[0].active;

    const { rows } = await db.query(
      `UPDATE public.custom_fields
       SET label = $1, options_json = $2::jsonb, is_metric = $3, active = $4
       WHERE id = $5
       RETURNING *`,
      [nextLabel, JSON.stringify(nextOptions), nextMetric, nextActive, id],
    );

    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "custom_fields",
      entityId: id,
      action: "update",
      changes: { label: nextLabel, is_metric: nextMetric, active: nextActive },
    });

    return jsonResponse({ data: rows[0] });
  }

  if (cfIdMatch && req.method === "DELETE") {
    if (!currentSale.administrator) {
      return jsonResponse(
        { message: "Solo el administrador puede eliminar variables." },
        403,
      );
    }
    const id = Number(cfIdMatch[1]);
    const { rows: existing } = await db.query<{
      id: number;
      is_base: boolean;
      key: string;
    }>(
      `SELECT id, is_base, key FROM public.custom_fields WHERE id = $1 LIMIT 1`,
      [id],
    );
    if (!existing[0]) {
      return jsonResponse({ message: "Variable no encontrada." }, 404);
    }
    if (existing[0].is_base) {
      return jsonResponse(
        {
          message:
            "Las variables base del CRM no se pueden eliminar (puedes desactivarlas).",
        },
        400,
      );
    }

    await db.query(`DELETE FROM public.custom_fields WHERE id = $1`, [id]);
    await recordAuditLog(db, {
      salesId: currentSale.id,
      entityType: "custom_fields",
      entityId: id,
      action: "delete",
      changes: { key: existing[0].key },
    });

    return jsonResponse({ data: { id } });
  }

  // ---------------------------------------------------------------------------
  // Consolidated Metrics Report (GET /api/reports/summary)
  // ---------------------------------------------------------------------------
  if (apiPath === "/reports/summary" && req.method === "GET") {
    const from = url.searchParams.get("from")?.trim() || null;
    const to = url.searchParams.get("to")?.trim() || null;
    const salesIdRaw = url.searchParams.get("salesId")?.trim();
    const salesId =
      salesIdRaw && /^\d+$/.test(salesIdRaw) ? Number(salesIdRaw) : null;
    const stage = url.searchParams.get("stage")?.trim() || null;
    const period = url.searchParams.get("period")?.trim() || null;
    const fieldKey = url.searchParams.get("fieldKey")?.trim() || null;
    const fieldValue = url.searchParams.get("fieldValue")?.trim() || null;

    const contactConds: string[] = [
      `NOT EXISTS (SELECT 1 FROM public.deletion_requests dr WHERE dr.entity_type = 'contacts' AND dr.entity_id = c.id AND dr.status = 'pending')`,
    ];
    const contactParams: unknown[] = [];

    const dealConds: string[] = [
      `d.archived_at IS NULL`,
      `NOT EXISTS (SELECT 1 FROM public.deletion_requests dr WHERE dr.entity_type = 'deals' AND dr.entity_id = d.id AND dr.status = 'pending')`,
    ];
    const dealParams: unknown[] = [];

    if (from) {
      contactParams.push(from);
      contactConds.push(
        `c.first_seen >= $${contactParams.length}::timestamptz`,
      );
      dealParams.push(from);
      dealConds.push(`d.created_at >= $${dealParams.length}::timestamptz`);
    }
    if (to) {
      const toEnd = to.length === 10 ? `${to}T23:59:59.999Z` : to;
      contactParams.push(toEnd);
      contactConds.push(
        `c.first_seen <= $${contactParams.length}::timestamptz`,
      );
      dealParams.push(toEnd);
      dealConds.push(`d.created_at <= $${dealParams.length}::timestamptz`);
    }
    if (salesId !== null) {
      contactParams.push(salesId);
      contactConds.push(`c.sales_id = $${contactParams.length}`);
      dealParams.push(salesId);
      dealConds.push(`d.sales_id = $${dealParams.length}`);
    }
    if (stage) {
      dealParams.push(stage);
      dealConds.push(`d.stage = $${dealParams.length}`);
    }
    if (period) {
      dealParams.push(period);
      dealConds.push(`d.period = $${dealParams.length}`);
      contactParams.push(period);
      contactConds.push(
        `(coalesce(c.custom_values->>'cohorte', '') = $${contactParams.length} OR EXISTS (
          SELECT 1 FROM public.deals pd
          WHERE pd.contact_ids @> ARRAY[c.id]
            AND pd.archived_at IS NULL
            AND pd.period = $${contactParams.length}
        ))`,
      );
    }

    if (!currentSale.administrator) {
      dealParams.push(Number(currentSale.id));
      const dSaleParam = `$${dealParams.length}::bigint`;
      dealConds.push(
        `NOT EXISTS (
          SELECT 1 FROM public.periods p
          WHERE p.code = d.period
            AND (
              (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
              OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${dSaleParam} = ANY(p.allowed_sales_ids)))
            )
        )`,
      );

      contactParams.push(Number(currentSale.id));
      const cSaleParam = `$${contactParams.length}::bigint`;
      contactConds.push(
        `NOT EXISTS (
          SELECT 1 FROM public.periods p
          WHERE p.code = COALESCE(
            (
              SELECT NULLIF(trim(d2.period), '')
              FROM public.deals d2
              WHERE d2.contact_ids @> ARRAY[c.id]
                AND d2.archived_at IS NULL
              ORDER BY d2.updated_at DESC NULLS LAST, d2.id DESC
              LIMIT 1
            ),
            NULLIF(trim(c.custom_values->>'cohorte'), '')
          )
            AND (
              (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
              OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${cSaleParam} = ANY(p.allowed_sales_ids)))
            )
        )`,
      );
    }

    const { rows: allCustomFields } = await db.query<{
      id: number;
      key: string;
      label: string;
      entity_type: "contact" | "deal";
      field_type: "text" | "number" | "select" | "boolean" | "date";
      options_json: string[];
      is_base: boolean;
      is_metric: boolean;
      active: boolean;
    }>(
      `SELECT id, key, label, entity_type, field_type, options_json, is_base, is_metric, active
       FROM public.custom_fields
       WHERE active = true
       ORDER BY is_base DESC, id ASC`,
    );

    if (fieldKey && fieldValue) {
      const matchedField = allCustomFields.find((f) => f.key === fieldKey);
      if (matchedField?.entity_type === "contact") {
        contactParams.push(fieldKey, fieldValue);
        contactConds.push(
          `coalesce(c.custom_values->>$${contactParams.length - 1}, '') = $${contactParams.length}`,
        );
      } else if (matchedField?.entity_type === "deal") {
        dealParams.push(fieldKey, fieldValue);
        dealConds.push(
          `coalesce(d.custom_values->>$${dealParams.length - 1}, '') = $${dealParams.length}`,
        );
      }
    }

    const contactWhere = `WHERE ${contactConds.join(" AND ")}`;
    const dealWhere = `WHERE ${dealConds.join(" AND ")}`;

    const [contactRowsRes, dealRowsRes, salesRes] = await Promise.all([
      db.query<{
        id: number;
        sales_id: number | null;
        custom_values: Record<string, unknown> | null;
      }>(
        `SELECT c.id, c.sales_id, c.custom_values FROM public.contacts c ${contactWhere}`,
        contactParams,
      ),
      db.query<{
        id: number;
        stage: string;
        amount: number | null;
        sales_id: number | null;
        custom_values: Record<string, unknown> | null;
      }>(
        `SELECT d.id, d.stage, d.amount, d.sales_id, d.custom_values FROM public.deals d ${dealWhere}`,
        dealParams,
      ),
      db.query<{
        id: number;
        first_name: string;
        last_name: string;
        email: string;
      }>(
        `SELECT id, first_name, last_name, email FROM public.sales WHERE disabled = false ORDER BY first_name ASC`,
      ),
    ]);

    const contacts = contactRowsRes.rows;
    const deals = dealRowsRes.rows;
    const salesList = salesRes.rows;

    const wonStages = new Set(["matriculado", "won"]);
    let matriculadosCount = 0;
    let totalAmount = 0;
    let wonAmount = 0;

    const stageMap = new Map<
      string,
      { stage: string; count: number; total_amount: number }
    >();
    for (const d of deals) {
      const amt = Number(d.amount ?? 0);
      totalAmount += amt;
      if (wonStages.has(d.stage)) {
        matriculadosCount += 1;
        wonAmount += amt;
      }
      const prev = stageMap.get(d.stage) ?? {
        stage: d.stage,
        count: 0,
        total_amount: 0,
      };
      prev.count += 1;
      prev.total_amount += amt;
      stageMap.set(d.stage, prev);
    }

    const bySalesMap = new Map<
      number,
      {
        sales_id: number;
        sales_name: string;
        contacts_count: number;
        deals_count: number;
        matriculados_count: number;
      }
    >();
    for (const s of salesList) {
      bySalesMap.set(s.id, {
        sales_id: s.id,
        sales_name: `${s.first_name} ${s.last_name}`.trim(),
        contacts_count: 0,
        deals_count: 0,
        matriculados_count: 0,
      });
    }
    for (const c of contacts) {
      if (c.sales_id && bySalesMap.has(c.sales_id)) {
        bySalesMap.get(c.sales_id)!.contacts_count += 1;
      }
    }
    for (const d of deals) {
      if (d.sales_id && bySalesMap.has(d.sales_id)) {
        const entry = bySalesMap.get(d.sales_id)!;
        entry.deals_count += 1;
        if (wonStages.has(d.stage)) {
          entry.matriculados_count += 1;
        }
      }
    }

    const customMetrics = allCustomFields
      .filter((f) => f.is_metric)
      .map((field) => {
        const sourceRows = field.entity_type === "contact" ? contacts : deals;
        if (field.field_type === "number") {
          let count = 0;
          let sum = 0;
          for (const row of sourceRows) {
            const raw = row.custom_values?.[field.key];
            if (raw !== undefined && raw !== null && raw !== "") {
              const num = Number(raw);
              if (Number.isFinite(num)) {
                count += 1;
                sum += num;
              }
            }
          }
          return {
            key: field.key,
            label: field.label,
            entity_type: field.entity_type,
            field_type: field.field_type,
            count,
            sum,
            avg: count > 0 ? Number((sum / count).toFixed(2)) : 0,
            breakdown: [] as Array<{ value: string; count: number }>,
          };
        }

        const counts = new Map<string, number>();
        for (const row of sourceRows) {
          const raw = row.custom_values?.[field.key];
          if (raw === undefined || raw === null || String(raw).trim() === "") {
            continue;
          }
          const val =
            typeof raw === "boolean" ? (raw ? "Sí" : "No") : String(raw).trim();
          counts.set(val, (counts.get(val) ?? 0) + 1);
        }
        const breakdown = Array.from(counts.entries())
          .map(([value, count]) => ({ value, count }))
          .sort((a, b) => b.count - a.count);

        return {
          key: field.key,
          label: field.label,
          entity_type: field.entity_type,
          field_type: field.field_type,
          count: breakdown.reduce((acc, item) => acc + item.count, 0),
          sum: 0,
          avg: 0,
          breakdown,
        };
      });

    const conversionRate =
      deals.length > 0
        ? Number(((matriculadosCount / deals.length) * 100).toFixed(1))
        : 0;

    return jsonResponse({
      data: {
        totals: {
          contactsCount: contacts.length,
          dealsCount: deals.length,
          matriculadosCount,
          conversionRate,
          totalAmount,
          wonAmount,
        },
        byStage: Array.from(stageMap.values()),
        bySales: Array.from(bySalesMap.values()),
        customMetrics,
        sales: salesList,
        customFields: allCustomFields,
      },
    });
  }

  return null;
}
