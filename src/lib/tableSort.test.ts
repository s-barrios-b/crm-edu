import { describe, expect, it } from "vitest";
import {
  compareTextOrNull,
  countOptions,
  getSortState,
  removeMultiSort,
  sortByCriteria,
  updateMultiSort,
  type SortCriterion,
} from "./tableSort";
import { safeExcelText } from "./safeExcelText";

type Col = "period" | "name";

type Row = {
  period: string;
  name: string;
};

const comparator = (a: Row, b: Row, col: Col, dir: "asc" | "desc") => {
  if (col === "period") {
    return compareTextOrNull(a.period, b.period, true, dir);
  }
  return compareTextOrNull(a.name, b.name, false, dir);
};

describe("tableSort (multi-column sort and autofilter option counts)", () => {
  it("appends criteria in order and preserves priority when flipping direction", () => {
    let criteria: SortCriterion<Col>[] = [];
    criteria = updateMultiSort(criteria, "period", "desc");
    criteria = updateMultiSort(criteria, "name", "desc");

    expect(criteria).toEqual([
      { col: "period", dir: "desc" },
      { col: "name", dir: "desc" },
    ]);
    expect(getSortState(criteria, "period")).toEqual({
      dir: "desc",
      priority: 1,
    });
    expect(getSortState(criteria, "name")).toEqual({
      dir: "desc",
      priority: 2,
    });

    criteria = updateMultiSort(criteria, "period", "asc");
    expect(criteria).toEqual([
      { col: "period", dir: "asc" },
      { col: "name", dir: "desc" },
    ]);
  });

  it("removes a criterion and reindexes priorities", () => {
    const initial: SortCriterion<Col>[] = [
      { col: "period", dir: "desc" },
      { col: "name", dir: "asc" },
    ];
    const next = removeMultiSort(initial, "period");
    expect(next).toEqual([{ col: "name", dir: "asc" }]);
    expect(getSortState(next, "period")).toEqual({ dir: null, priority: null });
    expect(getSortState(next, "name")).toEqual({ dir: "asc", priority: 1 });
  });

  it("sorts by multiple criteria keeping missing values last without mutating input", () => {
    const rows: Row[] = [
      { period: "—", name: "Zoe" },
      { period: "2026-1", name: "Ana" },
      { period: "2026-2", name: "Carlos" },
      { period: "2026-1", name: "Beatriz" },
      { period: "", name: "Mario" },
      { period: "2026-2", name: "Diana" },
    ];
    const snapshot = [...rows];

    const sorted = sortByCriteria(
      rows,
      [
        { col: "period", dir: "desc" },
        { col: "name", dir: "desc" },
      ],
      comparator,
      (a, b) => a.name.localeCompare(b.name, "es"),
    );

    expect(rows).toEqual(snapshot);
    expect(sorted.map((r) => `${r.period || "—"}:${r.name}`)).toEqual([
      "2026-2:Diana",
      "2026-2:Carlos",
      "2026-1:Beatriz",
      "2026-1:Ana",
      "—:Zoe",
      "—:Mario",
    ]);
  });

  it("places null, undefined, empty, and dash values at the end in asc and desc", () => {
    expect(compareTextOrNull("—", "2026-1", true, "asc")).toBeGreaterThan(0);
    expect(compareTextOrNull("—", "2026-1", true, "desc")).toBeGreaterThan(0);
    expect(compareTextOrNull(null, "Ana", false, "asc")).toBeGreaterThan(0);
    expect(compareTextOrNull(undefined, "Ana", false, "desc")).toBeGreaterThan(
      0,
    );
    expect(compareTextOrNull("Ana", "", false, "desc")).toBeLessThan(0);
    expect(compareTextOrNull(null, "—", false, "asc")).toBe(0);
  });

  it("counts and sorts autofilter options with numeric ordering support", () => {
    expect(countOptions(["10", "2", "10", "1"], true)).toEqual([
      { value: "1", label: "1", count: 1 },
      { value: "2", label: "2", count: 1 },
      { value: "10", label: "10", count: 2 },
    ]);
    expect(countOptions(["Beta", "Alfa", "Beta"])).toEqual([
      { value: "Alfa", label: "Alfa", count: 1 },
      { value: "Beta", label: "Beta", count: 2 },
    ]);
  });

  it("neutralizes spreadsheet formula injection prefixes", () => {
    expect(safeExcelText("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(safeExcelText("+123")).toBe("'+123");
    expect(safeExcelText("-cmd")).toBe("'-cmd");
    expect(safeExcelText("@user")).toBe("'@user");
    expect(safeExcelText("Maestría en Educación")).toBe(
      "Maestría en Educación",
    );
  });
});
