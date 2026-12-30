export type SortDirection = "asc" | "desc";

export type SortCriterion<K extends string> = {
  col: K;
  dir: SortDirection;
};

export type OptionCount = {
  value: string;
  label: string;
  count: number;
};

/**
 * Updates a multi-column sort list:
 * - If the column already exists, updates its direction while preserving priority.
 * - Otherwise appends it at the end (priority N + 1).
 */
export function updateMultiSort<K extends string>(
  current: readonly SortCriterion<K>[],
  col: K,
  dir: SortDirection,
): SortCriterion<K>[] {
  const idx = current.findIndex((c) => c.col === col);
  if (idx === -1) {
    return [...current, { col, dir }];
  }
  return current.map((c, i) => (i === idx ? { col, dir } : c));
}

/** Removes a column from the multi-column sort criteria list. */
export function removeMultiSort<K extends string>(
  current: readonly SortCriterion<K>[],
  col: K,
): SortCriterion<K>[] {
  return current.filter((c) => c.col !== col);
}

/** Returns the active sort direction and 1-based priority for a column. */
export function getSortState<K extends string>(
  current: readonly SortCriterion<K>[],
  col: K,
): { dir: SortDirection | null; priority: number | null } {
  const idx = current.findIndex((c) => c.col === col);
  if (idx === -1) return { dir: null, priority: null };
  return { dir: current[idx].dir, priority: idx + 1 };
}

function isMissing(value: string | null | undefined): boolean {
  if (value == null) return true;
  const trimmed = value.trim();
  return trimmed === "" || trimmed === "—";
}

/**
 * Compares two strings keeping missing values (`null`, `undefined`, `""`, `"—"`)
 * always at the end, in both ascending and descending order.
 */
export function compareTextOrNull(
  a: string | null | undefined,
  b: string | null | undefined,
  numeric = false,
  dir: SortDirection = "asc",
): number {
  const missingA = isMissing(a);
  const missingB = isMissing(b);
  if (missingA && missingB) return 0;
  if (missingA) return 1;
  if (missingB) return -1;
  const cmp = (a as string).localeCompare(b as string, "es", { numeric });
  return dir === "asc" ? cmp : -cmp;
}

/**
 * Sorts a shallow copy of `rows` by applying criteria sequentially until a
 * non-zero comparison is found, falling back to `tieBreaker` when equal.
 */
export function sortByCriteria<T, K extends string>(
  rows: readonly T[],
  criteria: readonly SortCriterion<K>[],
  comparator: (a: T, b: T, col: K, dir: SortDirection) => number,
  tieBreaker?: (a: T, b: T) => number,
): T[] {
  if (rows.length <= 1) return [...rows];
  return [...rows].sort((a, b) => {
    for (const criterion of criteria) {
      const cmp = comparator(a, b, criterion.col, criterion.dir);
      if (cmp !== 0) return cmp;
    }
    return tieBreaker ? tieBreaker(a, b) : 0;
  });
}

/** Groups and counts distinct values for Excel-style column autofilter menus. */
export function countOptions(
  values: readonly string[],
  numericSort = false,
): OptionCount[] {
  const map = new Map<string, number>();
  for (const v of values) {
    map.set(v, (map.get(v) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, "es", { numeric: numericSort }))
    .map(([value, count]) => ({ value, label: value, count }));
}
