import { ResponsiveBar } from "@nivo/bar";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bookmark,
  BookmarkPlus,
  Download,
  FileText,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { EmailTemplatesManager } from "./EmailTemplatesManager";
import { CanAccess, useNotify } from "ra-core";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { safeExcelText } from "@/lib/safeExcelText";
import {
  compareTextOrNull,
  countOptions,
  getSortState,
  removeMultiSort,
  sortByCriteria,
  updateMultiSort,
  type SortCriterion,
  type SortDirection,
} from "@/lib/tableSort";
import type { CustomFieldDefinition } from "../misc/CustomFieldsInputs";
import { ExcelColumnFilter } from "../misc/ExcelColumnFilter";
import { neonQueuedFetch } from "../providers/neon/requestQueue";
import { findDealLabel } from "../deals/dealUtils";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";

const numberFormatter = new Intl.NumberFormat("es-CO");

type StageTableCol = "stage" | "count";
type SalesTableCol =
  "sales_name" | "contacts_count" | "deals_count" | "matriculados_count";

interface SavedViewRow {
  id: number;
  name: string;
  entity_type: string;
  filters_json: {
    from?: string;
    to?: string;
    salesId?: string;
    stage?: string;
    period?: string;
    fieldKey?: string;
    fieldValue?: string;
  };
  created_by: number | null;
  is_shared: boolean;
}

interface SummaryReportResponse {
  totals: {
    contactsCount: number;
    dealsCount: number;
    matriculadosCount: number;
    conversionRate: number;
    totalAmount: number;
    wonAmount: number;
  };
  byStage: Array<{ stage: string; count: number; total_amount: number }>;
  bySales: Array<{
    sales_id: number;
    sales_name: string;
    contacts_count: number;
    deals_count: number;
    matriculados_count: number;
  }>;
  customMetrics: Array<{
    key: string;
    label: string;
    entity_type: "contact" | "deal";
    field_type: string;
    count: number;
    sum: number;
    avg: number;
    breakdown: Array<{ value: string; count: number }>;
  }>;
  sales: Array<{
    id: number;
    first_name: string;
    last_name: string;
    email: string;
  }>;
  customFields: CustomFieldDefinition[];
}

function escapeCsvCell(value: unknown): string {
  const safe = safeExcelText(String(value ?? ""));
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const ConsolidatedReportsPage = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const { dealStages, periods } = useConfigurationContext();
  const { selectedPeriod } = usePeriodContext();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [salesId, setSalesId] = useState("");
  const [stage, setStage] = useState("");
  const [period, setPeriod] = useState(() =>
    selectedPeriod && selectedPeriod !== "all" ? selectedPeriod : "",
  );
  const [fieldKey, setFieldKey] = useState("");
  const [fieldValue, setFieldValue] = useState("");

  useEffect(() => {
    setPeriod(selectedPeriod && selectedPeriod !== "all" ? selectedPeriod : "");
  }, [selectedPeriod]);
  const [selectedViewId, setSelectedViewId] = useState("");
  const [savingViewOpen, setSavingViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");
  const [newViewShared, setNewViewShared] = useState(false);
  const [stageSort, setStageSort] = useState<SortCriterion<StageTableCol>[]>(
    [],
  );
  const [stageFilterValues, setStageFilterValues] = useState<string[]>([]);
  const [salesSort, setSalesSort] = useState<SortCriterion<SalesTableCol>[]>(
    [],
  );
  const [salesFilterValues, setSalesFilterValues] = useState<string[]>([]);

  const { data: savedViews = [] } = useQuery({
    queryKey: ["saved-views", "reports"],
    queryFn: async () => {
      const res = await neonQueuedFetch("/api/saved-views?entityType=reports", {
        credentials: "include",
      });
      if (!res.ok) return [] as SavedViewRow[];
      const body = (await res.json()) as { data?: SavedViewRow[] };
      return body.data ?? [];
    },
  });

  const saveViewMutation = useMutation({
    mutationFn: async () => {
      const res = await neonQueuedFetch("/api/saved-views", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newViewName.trim(),
          entity_type: "reports",
          filters_json: {
            from,
            to,
            salesId,
            stage,
            period,
            fieldKey,
            fieldValue,
          },
          is_shared: newViewShared,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        data?: SavedViewRow;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo guardar la vista.");
      }
      return body.data;
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: ["saved-views", "reports"],
      });
      if (created?.id) setSelectedViewId(String(created.id));
      setNewViewName("");
      setNewViewShared(false);
      setSavingViewOpen(false);
      notify("Vista guardada correctamente.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al guardar vista.", {
        type: "error",
      });
    },
  });

  const deleteViewMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await neonQueuedFetch(`/api/saved-views/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo eliminar la vista.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["saved-views", "reports"],
      });
      setSelectedViewId("");
      notify("Vista eliminada.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al eliminar vista.", {
        type: "error",
      });
    },
  });

  const handleApplySavedView = (viewId: string) => {
    setSelectedViewId(viewId);
    const view = savedViews.find((v) => String(v.id) === viewId);
    if (!view) return;
    const f = view.filters_json ?? {};
    setFrom(f.from ?? "");
    setTo(f.to ?? "");
    setSalesId(f.salesId ?? "");
    setStage(f.stage ?? "");
    if (f.period !== undefined) setPeriod(f.period);
    setFieldKey(f.fieldKey ?? "");
    setFieldValue(f.fieldValue ?? "");
  };

  const handleClearFilters = () => {
    setFrom("");
    setTo("");
    setSalesId("");
    setStage("");
    setPeriod("");
    setFieldKey("");
    setFieldValue("");
    setSelectedViewId("");
  };

  const handleCopyPublicLeadUrl = async () => {
    const url = `${window.location.origin}/#/interesado`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`Enlace copiado: ${url}`, { type: "success" });
    } catch {
      notify(`Formulario Web-to-Lead: ${url}`, { type: "info" });
    }
  };

  const queryParams = useMemo(() => {
    const sp = new URLSearchParams();
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    if (salesId) sp.set("salesId", salesId);
    if (stage) sp.set("stage", stage);
    if (period) sp.set("period", period);
    if (fieldKey && fieldValue) {
      sp.set("fieldKey", fieldKey);
      sp.set("fieldValue", fieldValue);
    }
    return sp.toString();
  }, [from, to, salesId, stage, period, fieldKey, fieldValue]);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["reports-summary", queryParams],
    queryFn: async () => {
      const res = await neonQueuedFetch(
        `/api/reports/summary${queryParams ? `?${queryParams}` : ""}`,
        { credentials: "include" },
      );
      if (!res.ok) {
        throw new Error("No se pudo cargar el consolidado.");
      }
      const body = (await res.json()) as { data: SummaryReportResponse };
      return body.data;
    },
  });

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [
      ["Sección", "Indicador / Categoría", "Cantidad", "Valor / Detalle"],
      ["Resumen", "Total Contactos", String(data.totals.contactsCount), ""],
      ["Resumen", "Total Procesos", String(data.totals.dealsCount), ""],
      ["Resumen", "Matriculados", String(data.totals.matriculadosCount), ""],
      [
        "Resumen",
        "Tasa de Conversión (%)",
        `${data.totals.conversionRate}%`,
        "",
      ],
    ];

    for (const s of data.byStage) {
      rows.push([
        "Embudo por Etapa",
        findDealLabel(dealStages, s.stage) ?? s.stage,
        String(s.count),
        "",
      ]);
    }
    for (const u of data.bySales) {
      rows.push([
        "Por Gestor",
        u.sales_name,
        String(u.contacts_count),
        `Procesos: ${u.deals_count} | Matriculados: ${u.matriculados_count}`,
      ]);
    }
    for (const m of data.customMetrics) {
      if (m.field_type === "number") {
        rows.push([
          `Variable (${m.label})`,
          "Suma / Promedio",
          String(m.count),
          `Suma: ${m.sum} | Promedio: ${m.avg}`,
        ]);
      } else {
        for (const item of m.breakdown) {
          rows.push([
            `Variable (${m.label})`,
            item.value,
            String(item.count),
            "",
          ]);
        }
      }
    }

    const csvContent =
      "\uFEFF" + rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `consolidado-crm-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const funnelChartData = useMemo(() => {
    if (!data) return [];
    const byStageMap = new Map(data.byStage.map((r) => [r.stage, r]));
    const orderedStages = dealStages.filter(
      (s) => s.value !== "perdido" || (byStageMap.get(s.value)?.count ?? 0) > 0,
    );
    let prevCount: number | null = null;
    return orderedStages.map((st) => {
      const row = byStageMap.get(st.value);
      const count = row?.count ?? 0;
      const totalAmount = row?.total_amount ?? 0;
      const stepConversion =
        prevCount !== null && prevCount > 0
          ? Math.round((count / prevCount) * 100)
          : 100;
      if (st.value !== "perdido") {
        prevCount = count;
      }
      return {
        stage: st.label,
        stageKey: st.value,
        Procesos: count,
        totalAmount,
        stepConversion,
      };
    });
  }, [data, dealStages]);

  const salesChartData = useMemo(() => {
    if (!data) return [];
    return data.bySales.slice(0, 10).map((row) => ({
      gestor: row.sales_name.split(" ").slice(0, 2).join(" "),
      fullName: row.sales_name,
      Contactos: row.contacts_count,
      Procesos: row.deals_count,
      Matriculados: row.matriculados_count,
    }));
  }, [data]);

  return (
    <div className="max-w-6xl mx-auto mt-6 space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-semibold">
            Consolidado de Métricas — Posgrados
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyPublicLeadUrl}
          >
            <Link2 className="h-4 w-4 mr-1.5" />
            Enlace Web-to-Lead
          </Button>
          <Button onClick={handleExportCsv} disabled={!data}>
            <Download className="h-4 w-4 mr-1.5" />
            Exportar CSV
          </Button>
        </div>
      </div>

      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">Panel consolidado</TabsTrigger>
          <TabsTrigger value="templates">
            <FileText className="h-4 w-4 mr-1.5" />
            Plantillas
          </TabsTrigger>
          <CanAccess resource="custom_fields" action="edit">
            <TabsTrigger value="variables">
              <SlidersHorizontal className="h-4 w-4 mr-1.5" />
              Variables (Admin)
            </TabsTrigger>
          </CanAccess>
        </TabsList>

        <TabsContent value="summary" className="space-y-6 mt-4">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b">
                <div className="flex flex-wrap items-center gap-2">
                  <Bookmark className="h-4 w-4 text-muted-foreground" />
                  <Select
                    value={selectedViewId || "__none__"}
                    onValueChange={(val) =>
                      handleApplySavedView(
                        !val || val === "__none__" ? "" : val,
                      )
                    }
                  >
                    <SelectTrigger
                      aria-label="Vistas guardadas"
                      className="h-8 w-auto min-w-[200px] rounded-lg border-input bg-background px-2.5 text-xs shadow-none"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      <SelectItem
                        value="__none__"
                        className="rounded-md text-xs"
                      >
                        Vistas guardadas ({savedViews.length})
                      </SelectItem>
                      {savedViews.map((v) => (
                        <SelectItem
                          key={v.id}
                          value={String(v.id)}
                          className="rounded-md text-xs"
                        >
                          {v.name} {v.is_shared ? "(Compartida)" : "(Personal)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedViewId ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-destructive"
                      title="Eliminar vista seleccionada"
                      aria-label="Eliminar vista seleccionada"
                      disabled={deleteViewMutation.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            "¿Seguro que deseas eliminar la vista guardada seleccionada?",
                          )
                        ) {
                          deleteViewMutation.mutate(Number(selectedViewId));
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => setSavingViewOpen((v) => !v)}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 mr-1" />
                    Guardar vista actual
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={handleClearFilters}
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1" />
                    Limpiar filtros
                  </Button>
                </div>
              </div>

              {savingViewOpen ? (
                <form
                  className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newViewName.trim()) saveViewMutation.mutate();
                  }}
                >
                  <Input
                    placeholder="Nombre de la vista (ej.: Maestrías 2026-2)"
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    className="h-8 text-xs max-w-xs"
                    required
                  />
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newViewShared}
                      onChange={(e) => setNewViewShared(e.target.checked)}
                    />
                    Compartir (Admin)
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={saveViewMutation.isPending}
                  >
                    {saveViewMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : null}
                    Guardar
                  </Button>
                </form>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div>
                  <Label className="text-xs">Desde</Label>
                  <Input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Hasta</Label>
                  <Input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Gestor</Label>
                  <Select
                    value={salesId || "__all__"}
                    onValueChange={(val) =>
                      setSalesId(!val || val === "__all__" ? "" : val)
                    }
                  >
                    <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      <SelectItem
                        value="__all__"
                        className="rounded-md text-sm"
                      >
                        Todos los gestores
                      </SelectItem>
                      {data?.sales.map((s) => (
                        <SelectItem
                          key={s.id}
                          value={String(s.id)}
                          className="rounded-md text-sm"
                        >
                          {s.first_name} {s.last_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Etapa</Label>
                  <Select
                    value={stage || "__all__"}
                    onValueChange={(val) =>
                      setStage(!val || val === "__all__" ? "" : val)
                    }
                  >
                    <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      <SelectItem
                        value="__all__"
                        className="rounded-md text-sm"
                      >
                        Todas las etapas
                      </SelectItem>
                      {dealStages.map((st) => (
                        <SelectItem
                          key={st.value}
                          value={st.value}
                          className="rounded-md text-sm"
                        >
                          {st.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Periodo</Label>
                  <Select
                    value={period || "__all__"}
                    onValueChange={(val) =>
                      setPeriod(!val || val === "__all__" ? "" : val)
                    }
                  >
                    <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      <SelectItem
                        value="__all__"
                        className="rounded-md text-sm"
                      >
                        Todos los periodos
                      </SelectItem>
                      {(periods ?? ["2026-2", "2027-1"]).map((p) => (
                        <SelectItem
                          key={p}
                          value={p}
                          className="rounded-md text-sm"
                        >
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Variable</Label>
                  <Select
                    value={fieldKey || "__all__"}
                    onValueChange={(val) => {
                      setFieldKey(!val || val === "__all__" ? "" : val);
                      setFieldValue("");
                    }}
                  >
                    <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      <SelectItem
                        value="__all__"
                        className="rounded-md text-sm"
                      >
                        Todas
                      </SelectItem>
                      {data?.customFields.map((f) => (
                        <SelectItem
                          key={f.key}
                          value={f.key}
                          className="rounded-md text-sm"
                        >
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Valor variable</Label>
                  <Input
                    placeholder="Ej.: Maestría"
                    value={fieldValue}
                    disabled={!fieldKey}
                    onChange={(e) => setFieldValue(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {isPending ? (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Calculando métricas consolidadas...
            </div>
          ) : isError || !data ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>No se pudo cargar el consolidado de métricas.</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Contactos"
                  value={numberFormatter.format(data.totals.contactsCount)}
                />
                <KpiCard
                  label="Procesos activos"
                  value={numberFormatter.format(data.totals.dealsCount)}
                />
                <KpiCard
                  label="Matriculados"
                  value={String(data.totals.matriculadosCount)}
                />
                <KpiCard
                  label="Conversión"
                  value={`${data.totals.conversionRate}%`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Gráfica de embudo por etapa
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {funnelChartData.every((d) => d.Procesos === 0) ? (
                      <p className="text-sm text-muted-foreground py-8 text-center">
                        Sin procesos en el filtro actual para graficar.
                      </p>
                    ) : (
                      <div className="h-[280px]">
                        <ResponsiveBar
                          data={funnelChartData}
                          keys={["Procesos"]}
                          indexBy="stage"
                          margin={{ top: 16, right: 16, bottom: 72, left: 42 }}
                          padding={0.35}
                          colors={["#A3161A"]}
                          borderRadius={4}
                          axisBottom={{
                            tickSize: 0,
                            tickPadding: 8,
                            tickRotation: -28,
                          }}
                          axisLeft={{
                            tickSize: 0,
                            tickPadding: 6,
                          }}
                          labelSkipHeight={16}
                          labelTextColor="#ffffff"
                          tooltip={({ data: row }) => (
                            <div className="rounded-md bg-popover px-3 py-2 text-xs shadow-md border text-popover-foreground space-y-0.5">
                              <p className="font-semibold">{row.stage}</p>
                              <p>Procesos: {row.Procesos}</p>
                              <p>
                                Conversión vs etapa anterior:{" "}
                                {row.stepConversion}%
                              </p>
                            </div>
                          )}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Comparativa por gestor (Contactos vs. Matriculados)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {salesChartData.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-8 text-center">
                        Sin datos de gestores en el filtro actual.
                      </p>
                    ) : (
                      <div className="h-[280px]">
                        <ResponsiveBar
                          data={salesChartData}
                          keys={["Contactos", "Procesos", "Matriculados"]}
                          indexBy="gestor"
                          groupMode="grouped"
                          margin={{ top: 16, right: 16, bottom: 72, left: 42 }}
                          padding={0.28}
                          colors={["#2563eb", "#C9A227", "#078930"]}
                          borderRadius={3}
                          axisBottom={{
                            tickSize: 0,
                            tickPadding: 8,
                            tickRotation: -25,
                          }}
                          axisLeft={{
                            tickSize: 0,
                            tickPadding: 6,
                          }}
                          enableLabel={false}
                          legends={[
                            {
                              dataFrom: "keys",
                              anchor: "top",
                              direction: "row",
                              translateY: -16,
                              itemWidth: 96,
                              itemHeight: 16,
                              symbolSize: 10,
                            },
                          ]}
                          tooltip={({ id, value, data: row }) => (
                            <div className="rounded-md bg-popover px-3 py-1.5 text-xs shadow-md border text-popover-foreground">
                              <strong>{row.fullName}</strong> — {String(id)}:{" "}
                              {value}
                            </div>
                          )}
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Embudo por etapa de posgrado
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {data.byStage.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Sin negocios en el filtro actual.
                      </p>
                    ) : (
                      (() => {
                        const stageRows = data.byStage.map((row) => ({
                          ...row,
                          label:
                            findDealLabel(dealStages, row.stage) ?? row.stage,
                        }));
                        const stageOpts = countOptions(
                          stageRows.map((r) => r.label),
                        );
                        const filteredStages =
                          stageFilterValues.length > 0
                            ? stageRows.filter((r) =>
                                stageFilterValues.includes(r.label),
                              )
                            : stageRows;
                        const sortedStages =
                          stageSort.length > 0
                            ? sortByCriteria(
                                filteredStages,
                                stageSort,
                                (a, b, col, dir) =>
                                  col === "count"
                                    ? (a.count - b.count) *
                                      (dir === "asc" ? 1 : -1)
                                    : compareTextOrNull(
                                        a.label,
                                        b.label,
                                        false,
                                        dir,
                                      ),
                              )
                            : filteredStages;
                        const stageColState = getSortState(stageSort, "stage");
                        const countColState = getSortState(stageSort, "count");

                        return (
                          <div className="overflow-x-auto smooth-scrollbar">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th className="py-2">
                                    <ExcelColumnFilter
                                      title="Etapa"
                                      activeSort={stageColState.dir}
                                      sortPriority={stageColState.priority}
                                      onSort={(dir: SortDirection) =>
                                        setStageSort((prev) =>
                                          updateMultiSort(prev, "stage", dir),
                                        )
                                      }
                                      onClearSort={() =>
                                        setStageSort((prev) =>
                                          removeMultiSort(prev, "stage"),
                                        )
                                      }
                                      options={stageOpts}
                                      selected={stageFilterValues}
                                      onApplyFilter={setStageFilterValues}
                                    />
                                  </th>
                                  <th className="py-2 text-right">
                                    <ExcelColumnFilter
                                      title="Cantidad"
                                      numeric
                                      activeSort={countColState.dir}
                                      sortPriority={countColState.priority}
                                      onSort={(dir: SortDirection) =>
                                        setStageSort((prev) =>
                                          updateMultiSort(prev, "count", dir),
                                        )
                                      }
                                      onClearSort={() =>
                                        setStageSort((prev) =>
                                          removeMultiSort(prev, "count"),
                                        )
                                      }
                                      alignRight
                                    />
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {sortedStages.map((row) => (
                                  <tr
                                    key={row.stage}
                                    className="border-b last:border-0"
                                  >
                                    <td className="py-2 font-medium">
                                      {row.label}
                                    </td>
                                    <td className="py-2 text-right tabular-nums">
                                      {numberFormatter.format(row.count)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })()
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Gestión por usuario
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {(() => {
                      const salesOpts = countOptions(
                        data.bySales.map((r) => r.sales_name),
                      );
                      const filteredSales =
                        salesFilterValues.length > 0
                          ? data.bySales.filter((r) =>
                              salesFilterValues.includes(r.sales_name),
                            )
                          : data.bySales;
                      const sortedSales =
                        salesSort.length > 0
                          ? sortByCriteria(
                              filteredSales,
                              salesSort,
                              (a, b, col, dir) => {
                                const factor = dir === "asc" ? 1 : -1;
                                switch (col) {
                                  case "sales_name":
                                    return compareTextOrNull(
                                      a.sales_name,
                                      b.sales_name,
                                      false,
                                      dir,
                                    );
                                  case "contacts_count":
                                    return (
                                      (a.contacts_count - b.contacts_count) *
                                      factor
                                    );
                                  case "deals_count":
                                    return (
                                      (a.deals_count - b.deals_count) * factor
                                    );
                                  case "matriculados_count":
                                    return (
                                      (a.matriculados_count -
                                        b.matriculados_count) *
                                      factor
                                    );
                                }
                              },
                            )
                          : filteredSales;

                      const salesColProps = (col: SalesTableCol) => {
                        const st = getSortState(salesSort, col);
                        return {
                          activeSort: st.dir,
                          sortPriority: st.priority,
                          onSort: (dir: SortDirection) =>
                            setSalesSort((prev) =>
                              updateMultiSort(prev, col, dir),
                            ),
                          onClearSort: () =>
                            setSalesSort((prev) => removeMultiSort(prev, col)),
                        };
                      };

                      return (
                        <div className="overflow-x-auto smooth-scrollbar">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b text-left text-muted-foreground">
                                <th className="py-2">
                                  <ExcelColumnFilter
                                    title="Gestor"
                                    {...salesColProps("sales_name")}
                                    options={salesOpts}
                                    selected={salesFilterValues}
                                    onApplyFilter={setSalesFilterValues}
                                  />
                                </th>
                                <th className="py-2 text-right">
                                  <ExcelColumnFilter
                                    title="Contactos"
                                    numeric
                                    {...salesColProps("contacts_count")}
                                    alignRight
                                  />
                                </th>
                                <th className="py-2 text-right">
                                  <ExcelColumnFilter
                                    title="Negocios"
                                    numeric
                                    {...salesColProps("deals_count")}
                                    alignRight
                                  />
                                </th>
                                <th className="py-2 text-right">
                                  <ExcelColumnFilter
                                    title="Matriculados"
                                    numeric
                                    {...salesColProps("matriculados_count")}
                                    alignRight
                                  />
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {sortedSales.map((row) => (
                                <tr
                                  key={row.sales_id}
                                  className="border-b last:border-0"
                                >
                                  <td className="py-2 font-medium">
                                    {row.sales_name}
                                  </td>
                                  <td className="py-2 text-right tabular-nums">
                                    {numberFormatter.format(row.contacts_count)}
                                  </td>
                                  <td className="py-2 text-right tabular-nums">
                                    {numberFormatter.format(row.deals_count)}
                                  </td>
                                  <td className="py-2 text-right tabular-nums">
                                    {numberFormatter.format(
                                      row.matriculados_count,
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Métricas por variables base y personalizadas
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.customMetrics.map((metric) => (
                    <div
                      key={metric.key}
                      className="rounded-lg border p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm">
                          {metric.label}
                        </span>
                        <Badge variant="outline" className="text-xs">
                          {metric.entity_type === "contact"
                            ? "Contacto"
                            : "Negocio"}
                        </Badge>
                      </div>
                      {metric.field_type === "number" ? (
                        <div className="text-xs text-muted-foreground space-y-1">
                          <p>Registros con valor: {metric.count}</p>
                          <p>Suma: {metric.sum}</p>
                          <p>Promedio: {metric.avg}</p>
                        </div>
                      ) : metric.breakdown.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Sin valores registrados aún.
                        </p>
                      ) : (
                        <ul className="space-y-1 text-xs">
                          {metric.breakdown.slice(0, 6).map((b) => (
                            <li
                              key={b.value}
                              className="flex justify-between gap-2"
                            >
                              <span className="truncate">{b.value}</span>
                              <span className="font-semibold">{b.count}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="templates" className="mt-4">
          <EmailTemplatesManager />
        </TabsContent>

        <CanAccess resource="custom_fields" action="edit">
          <TabsContent value="variables" className="mt-4">
            <CustomFieldsManager />
          </TabsContent>
        </CanAccess>
      </Tabs>
    </div>
  );
};

const KpiCard = ({ label, value }: { label: string; value: string }) => (
  <Card>
    <CardContent className="pt-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </CardContent>
  </Card>
);

const CustomFieldsManager = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [entityType, setEntityType] = useState<"contact" | "deal">("contact");
  const [fieldType, setFieldType] = useState<
    "text" | "number" | "select" | "boolean" | "date"
  >("select");
  const [optionsText, setOptionsText] = useState("");

  const { data: fields, isPending } = useQuery({
    queryKey: ["custom-fields-admin"],
    queryFn: async () => {
      const res = await fetch("/api/custom-fields?includeInactive=true", {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Error al cargar variables");
      const body = (await res.json()) as { data: CustomFieldDefinition[] };
      return body.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const options = optionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/custom-fields", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          entity_type: entityType,
          field_type: fieldType,
          options_json: options,
          is_metric: true,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(body.message || "Error al crear variable");
      return body;
    },
    onSuccess: async () => {
      setLabel("");
      setOptionsText("");
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({
        queryKey: ["custom-fields-admin"],
      });
      await queryClient.invalidateQueries({ queryKey: ["reports-summary"] });
      notify("Variable creada correctamente.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error", { type: "error" });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const res = await fetch(`/api/custom-fields/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      if (!res.ok) throw new Error("Error al actualizar variable");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({
        queryKey: ["custom-fields-admin"],
      });
      await queryClient.invalidateQueries({ queryKey: ["reports-summary"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/custom-fields/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(body.message || "No se pudo eliminar");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({
        queryKey: ["custom-fields-admin"],
      });
      await queryClient.invalidateQueries({ queryKey: ["reports-summary"] });
      notify("Variable eliminada.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error", { type: "error" });
    },
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Agregar nueva variable personalizada
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim()) createMutation.mutate();
            }}
          >
            <div>
              <Label className="text-xs">Nombre visible</Label>
              <Input
                placeholder="Ej.: Beca solicitada"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
              />
            </div>
            <div>
              <Label className="text-xs">Aplica a</Label>
              <Select
                value={entityType}
                onValueChange={(val) =>
                  setEntityType(val as "contact" | "deal")
                }
              >
                <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-md">
                  <SelectItem value="contact" className="rounded-md text-sm">
                    Contacto
                  </SelectItem>
                  <SelectItem value="deal" className="rounded-md text-sm">
                    Negocio
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Tipo de dato</Label>
              <Select
                value={fieldType}
                onValueChange={(val) => setFieldType(val as any)}
              >
                <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-md">
                  <SelectItem value="select" className="rounded-md text-sm">
                    Lista desplegable
                  </SelectItem>
                  <SelectItem value="text" className="rounded-md text-sm">
                    Texto
                  </SelectItem>
                  <SelectItem value="number" className="rounded-md text-sm">
                    Número (métrica)
                  </SelectItem>
                  <SelectItem value="boolean" className="rounded-md text-sm">
                    Sí / No
                  </SelectItem>
                  <SelectItem value="date" className="rounded-md text-sm">
                    Fecha
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={createMutation.isPending}>
              <Plus className="h-4 w-4 mr-1" />
              Crear variable
            </Button>
            {fieldType === "select" ? (
              <div className="md:col-span-4">
                <Label className="text-xs">Opciones (separadas por coma)</Label>
                <Input
                  placeholder="Ej.: Sin beca, Beca 25%, Beca 50%, Convenio"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                />
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Variables configuradas</CardTitle>
        </CardHeader>
        <CardContent>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <div className="divide-y">
              {fields?.map((f) => (
                <div
                  key={f.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{f.label}</span>
                      <code className="text-xs text-muted-foreground">
                        {f.key}
                      </code>
                      <Badge variant="outline" className="text-xs">
                        {f.entity_type === "contact" ? "Contacto" : "Negocio"} ·{" "}
                        {f.field_type}
                      </Badge>
                      {f.is_base ? (
                        <Badge variant="secondary" className="text-xs">
                          Base
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={f.active ? "outline" : "secondary"}
                      onClick={() =>
                        toggleMutation.mutate({ id: f.id, active: !f.active })
                      }
                    >
                      {f.active ? "Activa" : "Inactiva"}
                    </Button>
                    {!f.is_base ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        aria-label={`Eliminar variable ${f.label}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Seguro que deseas eliminar la variable "${f.label}"?`,
                            )
                          ) {
                            deleteMutation.mutate(f.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

ConsolidatedReportsPage.path = "/reports";
