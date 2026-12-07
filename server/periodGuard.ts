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
      for (const cid of ids) {
        const err = await assertContactWritableBySale(
          db,
          cid,
          currentSale,
          incomingCohorte,
        );
        if (err) return err;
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

  if (resource === "deals") {
    params.push(Number(currentSale.id));
    const saleParam = `$${params.length}::bigint`;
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
    params.push(Number(currentSale.id));
    const saleParam = `$${params.length}::bigint`;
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

  return null;
}
