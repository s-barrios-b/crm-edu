import type { Pool } from "@neondatabase/serverless";
import { jsonResponse, type SessionSale } from "./auth.js";

interface PeriodPolicyRow {
  code: string;
  status: "open" | "closed";
  allow_gestor_view_when_closed: boolean;
  allowed_sales_ids: number[] | null;
}

async function loadPeriodsPolicy(db: Pool): Promise<PeriodPolicyRow[]> {
  try {
    const { rows } = await db.query<PeriodPolicyRow>(
      `SELECT code, status, allow_gestor_view_when_closed, allowed_sales_ids
       FROM public.periods`,
    );
    return rows ?? [];
  } catch {
    return [];
  }
}

function isSaleAllowedInPeriod(
  period: PeriodPolicyRow,
  saleId: number,
): boolean {
  if (
    !Array.isArray(period.allowed_sales_ids) ||
    period.allowed_sales_ids.length === 0
  ) {
    return true;
  }
  return period.allowed_sales_ids.map(Number).includes(Number(saleId));
}

function isPeriodWritableByGestor(
  period: PeriodPolicyRow,
  saleId: number,
): boolean {
  if (period.status === "closed") return false;
  return isSaleAllowedInPeriod(period, saleId);
}

function forbiddenPeriodResponse(periodCode?: string | null): Response {
  const label = periodCode ? `El periodo ${periodCode}` : "El periodo activo";
  return jsonResponse(
    {
      code: "period_closed",
      message: `${label} está cerrado o restringido (modo solo lectura para gestores).`,
    },
    403,
  );
}

export async function assertPeriodWritableBySale(
  db: Pool,
  periodCode: string | null | undefined,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (currentSale.administrator) return null;

  const periods = await loadPeriodsPolicy(db);
  if (periods.length === 0) return null;

  const code = periodCode?.trim();
  if (code) {
    const matched = periods.find((p) => p.code === code);
    if (matched && !isPeriodWritableByGestor(matched, currentSale.id)) {
      return forbiddenPeriodResponse(matched.code);
    }
    return null;
  }

  // No explicit period code: check if the gestor has at least one open writable period
  const hasAnyWritablePeriod = periods.some((p) =>
    isPeriodWritableByGestor(p, currentSale.id),
  );
  if (!hasAnyWritablePeriod) {
    return forbiddenPeriodResponse(null);
  }
  return null;
}

export async function assertContactWritableBySale(
  db: Pool,
  contactId: number | string,
  currentSale: SessionSale,
  incomingCohorte?: string | null,
): Promise<Response | null> {
  if (currentSale.administrator) return null;

  const periods = await loadPeriodsPolicy(db);
  if (periods.length === 0) return null;

  const byCode = new Map(periods.map((p) => [p.code, p]));

  if (incomingCohorte?.trim()) {
    const target = byCode.get(incomingCohorte.trim());
    if (target && !isPeriodWritableByGestor(target, currentSale.id)) {
      return forbiddenPeriodResponse(target.code);
    }
  }

  const numericId = Number(contactId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return assertPeriodWritableBySale(db, null, currentSale);
  }

  const [{ rows: contactRows }, { rows: dealRows }] = await Promise.all([
    db.query<{ cohorte: string | null }>(
      `SELECT NULLIF(trim(coalesce(custom_values->>'cohorte', '')), '') AS cohorte
       FROM public.contacts WHERE id = $1 LIMIT 1`,
      [numericId],
    ),
    db.query<{ period: string | null }>(
      `SELECT DISTINCT NULLIF(trim(coalesce(period, '')), '') AS period
       FROM public.deals
       WHERE contact_ids @> ARRAY[$1::bigint]
         AND archived_at IS NULL`,
      [numericId],
    ),
  ]);

  const linkedCodes = new Set<string>();
  const cohorte = contactRows[0]?.cohorte?.trim();
  if (cohorte) linkedCodes.add(cohorte);
  for (const d of dealRows) {
    const p = d.period?.trim();
    if (p) linkedCodes.add(p);
  }

  if (linkedCodes.size === 0) {
    // Contact has no explicit period: only allow if at least one period is open for this gestor
    const hasAnyWritablePeriod = periods.some((p) =>
      isPeriodWritableByGestor(p, currentSale.id),
    );
    if (!hasAnyWritablePeriod) {
      return forbiddenPeriodResponse(null);
    }
    return null;
  }

  const matchedPeriods = Array.from(linkedCodes)
    .map((c) => byCode.get(c))
    .filter((p): p is PeriodPolicyRow => Boolean(p));

  if (matchedPeriods.length === 0) {
    return null;
  }

  const hasOpenLinkedPeriod = matchedPeriods.some((p) =>
    isPeriodWritableByGestor(p, currentSale.id),
  );
  if (!hasOpenLinkedPeriod) {
    return forbiddenPeriodResponse(matchedPeriods[0].code);
  }

  return null;
}

export async function assertDealWritableBySale(
  db: Pool,
  dealId: number | string,
  currentSale: SessionSale,
  incomingPeriod?: string | null,
): Promise<Response | null> {
  if (currentSale.administrator) return null;

  const periods = await loadPeriodsPolicy(db);
  if (periods.length === 0) return null;

  if (incomingPeriod?.trim()) {
    const targetBlocked = await assertPeriodWritableBySale(
      db,
      incomingPeriod,
      currentSale,
    );
    if (targetBlocked) return targetBlocked;
  }

  const { rows } = await db.query<{ period: string | null }>(
    `SELECT period FROM public.deals WHERE id = $1 LIMIT 1`,
    [dealId],
  );
  const existingPeriod = rows[0]?.period?.trim() ?? null;
  return assertPeriodWritableBySale(db, existingPeriod, currentSale);
}

export async function assertResourceWriteAllowed(
  db: Pool,
  resource: string,
  action: "create" | "update" | "updateMany",
  id: string | number | null,
  data: Record<string, unknown>,
  currentSale: SessionSale,
  ids?: (string | number)[],
): Promise<Response | null> {
  if (currentSale.administrator) return null;

  const customValues =
    data.custom_values && typeof data.custom_values === "object"
      ? (data.custom_values as Record<string, unknown>)
      : null;

  if (resource === "deals") {
    const incomingPeriod =
      (typeof data.period === "string" && data.period.trim()) ||
      (typeof customValues?.cohorte_negocio === "string" &&
        customValues.cohorte_negocio.trim()) ||
      null;

    if (action === "create") {
      return assertPeriodWritableBySale(db, incomingPeriod, currentSale);
    }
    if (action === "update" && id != null) {
      return assertDealWritableBySale(db, id, currentSale, incomingPeriod);
    }
    if (action === "updateMany" && ids && ids.length > 0) {
      if (incomingPeriod) {
        const targetErr = await assertPeriodWritableBySale(
          db,
          incomingPeriod,
          currentSale,
        );
        if (targetErr) return targetErr;
      }
      const { rows } = await db.query<{ period: string | null }>(
        `SELECT DISTINCT period FROM public.deals WHERE id = ANY($1)`,
        [ids],
      );
      for (const r of rows) {
        const err = await assertPeriodWritableBySale(db, r.period, currentSale);
        if (err) return err;
      }
    }
    return null;
  }

  if (resource === "contacts") {
    const incomingCohorte =
      typeof customValues?.cohorte === "string"
        ? customValues.cohorte.trim()
        : null;

    if (action === "create") {
      return assertPeriodWritableBySale(db, incomingCohorte, currentSale);
    }
    if (action === "update" && id != null) {
      return assertContactWritableBySale(db, id, currentSale, incomingCohorte);
    }
    if (action === "updateMany" && ids && ids.length > 0) {
      const numericIds = ids
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
      if (numericIds.length === 0) return null;

      const periods = await loadPeriodsPolicy(db);
      if (periods.length === 0) return null;
      const byCode = new Map(periods.map((p) => [p.code, p]));

      if (incomingCohorte) {
        const target = byCode.get(incomingCohorte);
        if (target && !isPeriodWritableByGestor(target, currentSale.id)) {
          return forbiddenPeriodResponse(target.code);
        }
      }

      // Vectorized check (avoids N+1 queries per contact)
      const [{ rows: contactRows }, { rows: dealRows }] = await Promise.all([
        db.query<{
          id: number;
          cohorte: string | null;
        }>(
          `SELECT id, NULLIF(trim(coalesce(custom_values->>'cohorte', '')), '') AS cohorte
           FROM public.contacts
           WHERE id = ANY($1::bigint[])`,
          [numericIds],
        ),
        db.query<{
          contact_id: number;
          period: string | null;
        }>(
          `SELECT cid AS contact_id, NULLIF(trim(coalesce(d.period, '')), '') AS period
           FROM public.deals d, unnest(d.contact_ids) AS cid
           WHERE cid = ANY($1::bigint[]) AND d.archived_at IS NULL`,
          [numericIds],
        ),
      ]);

      const hasAnyWritablePeriod = periods.some((p) =>
        isPeriodWritableByGestor(p, currentSale.id),
      );
      const linkedByContact = new Map<number, Set<string>>();
      for (const r of contactRows) {
        const set = linkedByContact.get(Number(r.id)) ?? new Set<string>();
        if (r.cohorte?.trim()) set.add(r.cohorte.trim());
        linkedByContact.set(Number(r.id), set);
      }
      for (const d of dealRows) {
        const set =
          linkedByContact.get(Number(d.contact_id)) ?? new Set<string>();
        if (d.period?.trim()) set.add(d.period.trim());
        linkedByContact.set(Number(d.contact_id), set);
      }

      for (const cid of numericIds) {
        const codes = linkedByContact.get(cid);
        if (!codes || codes.size === 0) {
          if (!hasAnyWritablePeriod) return forbiddenPeriodResponse(null);
          continue;
        }
        const matched = Array.from(codes)
          .map((c) => byCode.get(c))
          .filter((p): p is PeriodPolicyRow => Boolean(p));
        if (
          matched.length > 0 &&
          !matched.some((p) => isPeriodWritableByGestor(p, currentSale.id))
        ) {
          return forbiddenPeriodResponse(matched[0].code);
        }
      }
    }
    return null;
  }

  if (resource === "contact_notes" || resource === "tasks") {
    let contactId = data.contact_id as number | string | undefined;
    if (contactId == null && action === "update" && id != null) {
      const { rows } = await db.query<{ contact_id: number }>(
        `SELECT contact_id FROM public."${resource}" WHERE id = $1 LIMIT 1`,
        [id],
      );
      contactId = rows[0]?.contact_id;
    }
    if (contactId != null) {
      return assertContactWritableBySale(db, contactId, currentSale);
    }
    return assertPeriodWritableBySale(db, null, currentSale);
  }

  if (resource === "deal_notes") {
    let dealId = data.deal_id as number | string | undefined;
    if (dealId == null && action === "update" && id != null) {
      const { rows } = await db.query<{ deal_id: number }>(
        `SELECT deal_id FROM public.deal_notes WHERE id = $1 LIMIT 1`,
        [id],
      );
      dealId = rows[0]?.deal_id;
    }
    if (dealId != null) {
      return assertDealWritableBySale(db, dealId, currentSale);
    }
    return assertPeriodWritableBySale(db, null, currentSale);
  }

  return null;
}

export async function assertDeletionRequestAllowed(
  db: Pool,
  entityType: string,
  entityId: number,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (currentSale.administrator) return null;

  if (entityType === "contacts") {
    return assertContactWritableBySale(db, entityId, currentSale);
  }
  if (entityType === "deals") {
    return assertDealWritableBySale(db, entityId, currentSale);
  }
  if (entityType === "tasks" || entityType === "contact_notes") {
    const { rows } = await db.query<{ contact_id: number }>(
      `SELECT contact_id FROM public."${entityType}" WHERE id = $1 LIMIT 1`,
      [entityId],
    );
    if (rows[0]?.contact_id != null) {
      return assertContactWritableBySale(db, rows[0].contact_id, currentSale);
    }
  }
  if (entityType === "deal_notes") {
    const { rows } = await db.query<{ deal_id: number }>(
      `SELECT deal_id FROM public.deal_notes WHERE id = $1 LIMIT 1`,
      [entityId],
    );
    if (rows[0]?.deal_id != null) {
      return assertDealWritableBySale(db, rows[0].deal_id, currentSale);
    }
  }
  return null;
}

export function buildPeriodVisibilityCondition(
  resource: string,
  currentSale: SessionSale,
  params: unknown[],
): string | null {
  if (currentSale.administrator) return null;

  const pushSaleParam = () => {
    params.push(Number(currentSale.id));
    return `$${params.length}::bigint`;
  };

  if (resource === "deals") {
    const saleParam = pushSaleParam();
    return `NOT EXISTS (
      SELECT 1 FROM public.periods p
      WHERE p.code = public."deals"."period"
        AND (
          (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
          OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
        )
    )`;
  }

  if (resource === "contacts_summary") {
    const saleParam = pushSaleParam();
    return `NOT EXISTS (
      SELECT 1 FROM public.periods p
      WHERE p.code = COALESCE(
        NULLIF(trim(public."contacts_summary"."latest_deal_period"), ''),
        NULLIF(trim(public."contacts_summary"."custom_values"->>'cohorte'), '')
      )
        AND (
          (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
          OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
        )
    )`;
  }

  if (resource === "contacts") {
    const saleParam = pushSaleParam();
    return `NOT EXISTS (
      SELECT 1 FROM public.periods p
      WHERE p.code = COALESCE(
        (
          SELECT NULLIF(trim(d.period), '')
          FROM public.deals d
          WHERE d.contact_ids @> ARRAY[public."contacts"."id"]
            AND d.archived_at IS NULL
          ORDER BY d.updated_at DESC NULLS LAST, d.id DESC
          LIMIT 1
        ),
        NULLIF(trim(public."contacts"."custom_values"->>'cohorte'), '')
      )
        AND (
          (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
          OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
        )
    )`;
  }

  if (resource === "contact_notes" || resource === "tasks") {
    const saleParam = pushSaleParam();
    return `NOT EXISTS (
      SELECT 1 FROM public.contacts c
      JOIN public.periods p ON p.code = COALESCE(
        (
          SELECT NULLIF(trim(d.period), '')
          FROM public.deals d
          WHERE d.contact_ids @> ARRAY[c.id]
            AND d.archived_at IS NULL
          ORDER BY d.updated_at DESC NULLS LAST, d.id DESC
          LIMIT 1
        ),
        NULLIF(trim(c.custom_values->>'cohorte'), '')
      )
      WHERE c.id = public."${resource}"."contact_id"
        AND (
          (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
          OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
        )
    )`;
  }

  if (resource === "deal_notes") {
    const saleParam = pushSaleParam();
    return `NOT EXISTS (
      SELECT 1 FROM public.deals d
      JOIN public.periods p ON p.code = d.period
      WHERE d.id = public."deal_notes"."deal_id"
        AND (
          (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
          OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
        )
    )`;
  }

  if (resource === "activity_log") {
    const saleParam = pushSaleParam();
    return `(
      (public."activity_log"."deal" IS NULL AND public."activity_log"."contact" IS NULL)
      OR NOT EXISTS (
        SELECT 1 FROM public.periods p
        WHERE p.code = COALESCE(
          NULLIF(trim(public."activity_log"."deal"->>'period'), ''),
          NULLIF(trim(public."activity_log"."contact"->'custom_values'->>'cohorte'), '')
        )
          AND (
            (p.status = 'closed' AND p.allow_gestor_view_when_closed = false)
            OR (cardinality(p.allowed_sales_ids) > 0 AND NOT (${saleParam} = ANY(p.allowed_sales_ids)))
          )
      )
    )`;
  }

  return null;
}

export async function isEntityReadableBySale(
  db: Pool,
  entityType: string,
  entityId: number | string,
  currentSale: SessionSale,
): Promise<boolean> {
  if (currentSale.administrator) return true;

  const numericId = Number(entityId);
  if (!Number.isInteger(numericId) || numericId <= 0) return false;

  const params: unknown[] = [numericId];
  let table: string | null = null;
  if (entityType === "contacts" || entityType === "contacts_summary") {
    table = "contacts";
  } else if (entityType === "deals") {
    table = "deals";
  } else if (entityType === "contact_notes") {
    table = "contact_notes";
  } else if (entityType === "deal_notes") {
    table = "deal_notes";
  } else if (entityType === "tasks") {
    table = "tasks";
  } else {
    return true;
  }

  const cond = buildPeriodVisibilityCondition(table, currentSale, params);
  if (!cond) return true;

  const { rows } = await db.query<{ ok: number }>(
    `SELECT 1 AS ok FROM public."${table}" WHERE id = $1 AND ${cond} LIMIT 1`,
    params,
  );
  return rows.length > 0;
}
