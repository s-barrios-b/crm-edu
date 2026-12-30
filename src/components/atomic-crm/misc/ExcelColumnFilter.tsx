import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownAZ, ArrowUpZA, Check, Filter, Search, X } from "lucide-react";
import type { OptionCount, SortDirection } from "@/lib/tableSort";

type ExcelColumnFilterProps = {
  title: string;
  numeric?: boolean;
  activeSort: SortDirection | null;
  onSort: (dir: SortDirection) => void;
  sortPriority?: number | null;
  onClearSort?: () => void;
  options?: OptionCount[];
  selected?: string[]; // empty = all selected (no active filter)
  onApplyFilter?: (values: string[]) => void;
  alignRight?: boolean;
};

export function ExcelColumnFilter({
  title,
  numeric = false,
  activeSort,
  onSort,
  sortPriority = null,
  onClearSort,
  options,
  selected = [],
  onApplyFilter,
  alignRight = false,
}: ExcelColumnFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasFilter = selected.length > 0;
  const isActive = hasFilter || activeSort !== null;

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 264;
      let left = alignRight ? rect.right - menuWidth : rect.left;
      if (left + menuWidth > window.innerWidth - 12) {
        left = Math.max(12, window.innerWidth - menuWidth - 12);
      }
      if (left < 12) left = 12;
      const top = Math.min(rect.bottom + 6, window.innerHeight - 360);
      setCoords({ top: Math.max(12, top), left });
    }
    setSearch("");
    if (options) {
      setDraft(selected.length > 0 ? selected : options.map((o) => o.value));
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 0);

    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (
        popoverRef.current &&
        e.target instanceof Node &&
        popoverRef.current.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    if (!options) return [];
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, search]);

  const allChecked = Boolean(
    options && options.length > 0 && draft.length === options.length,
  );

  const toggleValue = (value: string) => {
    setDraft((prev) =>
      prev.includes(value) ? prev.filter((x) => x !== value) : [...prev, value],
    );
  };

  const toggleAll = () => {
    if (!options) return;
    setDraft(allChecked ? [] : options.map((o) => o.value));
  };

  const apply = () => {
    if (!options || !onApplyFilter) return;
    if (draft.length === 0 || draft.length === options.length) {
      onApplyFilter([]);
    } else {
      onApplyFilter(draft);
    }
    setOpen(false);
  };

  const clearColumn = () => {
    onApplyFilter?.([]);
    setOpen(false);
  };

  return (
    <div className="inline-flex items-center">
      <button
        ref={btnRef}
        type="button"
        onClick={toggleMenu}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs font-semibold tracking-wide transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 ${
          isActive
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
        }`}
      >
        <span className="whitespace-nowrap">{title}</span>
        {activeSort === "asc" && (
          <ArrowDownAZ className="h-3.5 w-3.5 shrink-0" />
        )}
        {activeSort === "desc" && (
          <ArrowUpZA className="h-3.5 w-3.5 shrink-0" />
        )}
        {activeSort !== null && sortPriority != null && (
          <span
            aria-label={`Orden ${sortPriority}, ${activeSort === "asc" ? "ascendente" : "descendente"}`}
            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground tabular-nums"
          >
            {sortPriority}
          </span>
        )}
        <span
          className={`inline-flex h-4 w-4 items-center justify-center rounded ${
            hasFilter
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground/70"
          }`}
        >
          <Filter className="h-2.5 w-2.5" />
        </span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={`Filtro y orden de ${title}`}
          style={{ top: coords.top, left: coords.left }}
          className="fixed z-50 w-[264px] overflow-hidden rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-lg normal-case font-normal"
        >
          <div className="flex items-center justify-between border-b border-border/60 bg-muted/50 px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {title}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={`Cerrar filtro de ${title}`}
              className="rounded-md p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="border-b border-border/60 p-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onSort("asc");
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeSort === "asc"
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/70 hover:text-accent-foreground"
              }`}
            >
              <ArrowDownAZ className="h-4 w-4 shrink-0" />
              <span>{numeric ? "Ordenar menor a mayor" : "Ordenar A → Z"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSort("desc");
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeSort === "desc"
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/70 hover:text-accent-foreground"
              }`}
            >
              <ArrowUpZA className="h-4 w-4 shrink-0" />
              <span>{numeric ? "Ordenar mayor a menor" : "Ordenar Z → A"}</span>
            </button>
            {activeSort !== null && onClearSort && (
              <button
                type="button"
                onClick={() => {
                  onClearSort();
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent/70 hover:text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5 shrink-0" />
                <span>Quitar orden de esta columna</span>
              </button>
            )}
          </div>

          {options && onApplyFilter && (
            <>
              <div className="p-2 border-b border-border/60 space-y-2">
                {options.length > 5 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      ref={inputRef}
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar en esta columna..."
                      className="w-full rounded-lg border border-input bg-background py-1.5 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-ring"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 px-1 text-xs font-medium text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAll}
                    className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                  />
                  <span>Seleccionar todo ({options.length})</span>
                </label>
              </div>

              <ul className="max-h-48 overflow-y-auto overscroll-contain smooth-scrollbar p-1.5 space-y-0.5">
                {filteredOptions.length === 0 ? (
                  <li className="p-3 text-center text-xs text-muted-foreground">
                    Sin coincidencias
                  </li>
                ) : (
                  filteredOptions.map((option) => {
                    const checked = draft.includes(option.value);
                    return (
                      <li key={option.value}>
                        <label className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent/70 cursor-pointer select-none transition-colors duration-150">
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleValue(option.value)}
                              className="h-3.5 w-3.5 shrink-0 accent-primary rounded cursor-pointer"
                            />
                            <span
                              className="truncate text-foreground"
                              title={option.label}
                            >
                              {option.label}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-muted border border-border/60 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
                            {option.count}
                          </span>
                        </label>
                      </li>
                    );
                  })
                )}
              </ul>

              <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-muted/50 px-2.5 py-2">
                <button
                  type="button"
                  onClick={clearColumn}
                  className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors duration-150 cursor-pointer"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={apply}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Aplicar</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
