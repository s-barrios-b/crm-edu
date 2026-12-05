import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Download,
  FileText,
  Loader2,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { EmailTemplatesManager } from "./EmailTemplatesManager";
import { CanAccess, useNotify } from "ra-core";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CustomFieldDefinition } from "../misc/CustomFieldsInputs";
import { findDealLabel } from "../deals/dealUtils";
import { useConfigurationContext } from "../root/ConfigurationContext";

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
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const ConsolidatedReportsPage = () => {
  const { dealStages, currency } = useConfigurationContext();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [salesId, setSalesId] = useState("");
  const [stage, setStage] = useState("");
  const [fieldKey, setFieldKey] = useState("");
  const [fieldValue, setFieldValue] = useState("");

  const queryParams = useMemo(() => {
    const sp = new URLSearchParams();
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    if (salesId) sp.set("salesId", salesId);
    if (stage) sp.set("stage", stage);
    if (fieldKey && fieldValue) {
      sp.set("fieldKey", fieldKey);
      sp.set("fieldValue", fieldValue);
    }
    return sp.toString();
  }, [from, to, salesId, stage, fieldKey, fieldValue]);

  const { data, isPending } = useQuery({
    queryKey: ["reports-summary", queryParams],
    queryFn: async () => {
      const res = await fetch(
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
      ["Resumen", "Total Negocios", String(data.totals.dealsCount), ""],
      ["Resumen", "Matriculados", String(data.totals.matriculadosCount), ""],
      [
        "Resumen",
        "Tasa de Conversión (%)",
        `${data.totals.conversionRate}%`,
        "",
      ],
      [
        "Resumen",
        "Presupuesto Total",
        String(data.totals.totalAmount),
        currency,
      ],
    ];

    for (const s of data.byStage) {
      rows.push([
        "Embudo por Etapa",
        findDealLabel(dealStages, s.stage) ?? s.stage,
        String(s.count),
        String(s.total_amount),
      ]);
    }
    for (const u of data.bySales) {
      rows.push([
        "Por Gestor",
        u.sales_name,
        String(u.contacts_count),
        `Negocios: ${u.deals_count} | Matriculados: ${u.matriculados_count}`,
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

  return (
    <div className="max-w-6xl mx-auto mt-6 space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-semibold">
            Consolidado de Métricas — Posgrados
          </h1>
        </div>
        <Button onClick={handleExportCsv} disabled={!data}>
          <Download className="h-4 w-4 mr-1.5" />
          Exportar CSV
        </Button>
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
            <CardContent className="pt-6">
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
                  <select
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                    value={salesId}
                    onChange={(e) => setSalesId(e.target.value)}
                  >
                    <option value="">Todos los gestores</option>
                    {data?.sales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.first_name} {s.last_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Etapa</Label>
                  <select
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                  >
                    <option value="">Todas las etapas</option>
                    {dealStages.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Variable</Label>
                  <select
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                    value={fieldKey}
                    onChange={(e) => {
                      setFieldKey(e.target.value);
                      setFieldValue("");
                    }}
                  >
                    <option value="">Todas</option>
                    {data?.customFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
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

          {isPending || !data ? (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Calculando métricas consolidadas...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard
                  label="Contactos"
                  value={String(data.totals.contactsCount)}
                />
                <KpiCard
                  label="Negocios activos"
                  value={String(data.totals.dealsCount)}
                />
                <KpiCard
                  label="Matriculados"
                  value={String(data.totals.matriculadosCount)}
                />
                <KpiCard
                  label="Conversión"
                  value={`${data.totals.conversionRate}%`}
                />
                <KpiCard
                  label="Presupuesto ganado"
                  value={data.totals.wonAmount.toLocaleString("es-CO", {
                    style: "currency",
                    currency,
                    maximumFractionDigits: 0,
                  })}
                />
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
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="py-2">Etapa</th>
                            <th className="py-2 text-right">Cantidad</th>
                            <th className="py-2 text-right">Presupuesto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.byStage.map((row) => (
                            <tr
                              key={row.stage}
                              className="border-b last:border-0"
                            >
                              <td className="py-2 font-medium">
                                {findDealLabel(dealStages, row.stage) ??
                                  row.stage}
                              </td>
                              <td className="py-2 text-right">{row.count}</td>
                              <td className="py-2 text-right">
                                {row.total_amount.toLocaleString("es-CO")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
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
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2">Gestor</th>
                          <th className="py-2 text-right">Contactos</th>
                          <th className="py-2 text-right">Negocios</th>
                          <th className="py-2 text-right">Matriculados</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.bySales.map((row) => (
                          <tr
                            key={row.sales_id}
                            className="border-b last:border-0"
                          >
                            <td className="py-2 font-medium">
                              {row.sales_name}
                            </td>
                            <td className="py-2 text-right">
                              {row.contacts_count}
                            </td>
                            <td className="py-2 text-right">
                              {row.deals_count}
                            </td>
                            <td className="py-2 text-right">
                              {row.matriculados_count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
              <select
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={entityType}
                onChange={(e) =>
                  setEntityType(e.target.value as "contact" | "deal")
                }
              >
                <option value="contact">Contacto</option>
                <option value="deal">Negocio</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Tipo de dato</Label>
              <select
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value as any)}
              >
                <option value="select">Lista desplegable</option>
                <option value="text">Texto</option>
                <option value="number">Número (métrica)</option>
                <option value="boolean">Sí / No</option>
                <option value="date">Fecha</option>
              </select>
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
                        onClick={() => deleteMutation.mutate(f.id)}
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
