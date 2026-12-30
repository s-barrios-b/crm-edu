import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { CanAccess, Navigate, useNotify } from "ra-core";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { neonQueuedFetch } from "../providers/neon/requestQueue";
import type { PeriodItem } from "../root/PeriodContext";

interface SaleRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  administrator: boolean;
  disabled: boolean;
}

export const PeriodsPage = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [allowViewWhenClosed, setAllowViewWhenClosed] = useState(false);
  const [allowedSalesIds, setAllowedSalesIds] = useState<number[]>([]);

  const {
    data: periods = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["periods"],
    queryFn: async () => {
      const res = await neonQueuedFetch("/api/periods", {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Error al cargar periodos");
      const body = (await res.json()) as { data?: PeriodItem[] };
      return body.data ?? [];
    },
  });

  const { data: salesList = [] } = useQuery({
    queryKey: ["sales-for-periods"],
    queryFn: async () => {
      const res = await neonQueuedFetch("/api/data/sales/list", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filter: { disabled: false },
          pagination: { page: 1, perPage: 100 },
          sort: { field: "first_name", order: "ASC" },
        }),
      });
      if (!res.ok) return [] as SaleRow[];
      const body = (await res.json()) as { data?: SaleRow[] };
      return (body.data ?? []).filter((s) => !s.administrator);
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await neonQueuedFetch("/api/periods", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim() || `Periodo ${code.trim()}`,
          is_default: isDefault,
          allow_gestor_view_when_closed: allowViewWhenClosed,
          allowed_sales_ids: allowedSalesIds,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo crear el periodo.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["periods"] });
      setCode("");
      setName("");
      setIsDefault(false);
      setAllowViewWhenClosed(false);
      setAllowedSalesIds([]);
      notify("Periodo creado correctamente.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al crear periodo.", {
        type: "error",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (payload: {
      id: number;
      patch: Record<string, unknown>;
    }) => {
      const res = await neonQueuedFetch(`/api/periods/${payload.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload.patch),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo actualizar el periodo.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["periods"] });
      notify("Periodo actualizado.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al actualizar.", {
        type: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await neonQueuedFetch(`/api/periods/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo eliminar el periodo.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["periods"] });
      notify("Periodo eliminado.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al eliminar.", {
        type: "error",
      });
    },
  });

  const toggleAllowedSale = (id: number) => {
    setAllowedSalesIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <CanAccess
      resource="configuration"
      action="edit"
      accessDenied={<Navigate to="/access-denied" />}
    >
      <div className="max-w-4xl mx-auto mt-6 space-y-6 pb-10">
        <div className="flex items-center gap-2.5">
          <Calendar className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold">
              Gestión de Periodos (Cohortes)
            </h1>
            <p className="text-sm text-muted-foreground">
              Abre, cierra o restringe el acceso por gestor a cada periodo
              académico.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nuevo periodo</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) createMutation.mutate();
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="period_code">Código (ej. 2027-1)</Label>
                  <Input
                    id="period_code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="2027-1"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="period_name">Nombre visible</Label>
                  <Input
                    id="period_name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Periodo 2027-1"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Marcar como periodo predeterminado
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowViewWhenClosed}
                    onChange={(e) => setAllowViewWhenClosed(e.target.checked)}
                  />
                  Permitir consulta a gestores si se cierra
                </label>
              </div>

              {salesList.length > 0 ? (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Restringir acceso a gestores específicos (vacío = todos los
                    gestores)
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {salesList.map((s) => {
                      const active = allowedSalesIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleAllowedSale(s.id)}
                          className={`rounded-md border px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                            active
                              ? "border-primary bg-primary/10 text-primary font-medium"
                              : "border-border text-muted-foreground hover:bg-muted"
                          }`}
                        >
                          {s.first_name} {s.last_name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex justify-end">
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <Plus className="h-4 w-4 mr-1.5" />
                  )}
                  Crear periodo
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Periodos configurados ({periods.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isPending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : isError ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                <span>No se pudieron cargar los periodos.</span>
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
              <div className="divide-y">
                {periods.map((p) => (
                  <div
                    key={p.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{p.code}</span>
                        <span className="text-xs text-muted-foreground">
                          {p.name}
                        </span>
                        <Badge
                          variant={
                            p.status === "open" ? "default" : "secondary"
                          }
                          className="text-xs"
                        >
                          {p.status === "open" ? "Abierto" : "Cerrado"}
                        </Badge>
                        {p.is_default ? (
                          <Badge variant="outline" className="text-xs">
                            Predeterminado
                          </Badge>
                        ) : null}
                        {p.allowed_sales_ids?.length > 0 ? (
                          <Badge variant="outline" className="text-xs">
                            Restringido ({p.allowed_sales_ids.length} gestores)
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Procesos: {p.nb_deals ?? 0} ·{" "}
                        {p.status === "closed"
                          ? p.allow_gestor_view_when_closed
                            ? "Gestores: solo lectura"
                            : "Gestores: sin acceso"
                          : "Gestores: lectura y escritura"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {!p.is_default ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updateMutation.isPending}
                          onClick={() =>
                            updateMutation.mutate({
                              id: p.id,
                              patch: { is_default: true },
                            })
                          }
                        >
                          <Star className="h-3.5 w-3.5 mr-1" />
                          Predeterminado
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            id: p.id,
                            patch: {
                              status: p.status === "open" ? "closed" : "open",
                            },
                          })
                        }
                      >
                        {p.status === "open" ? (
                          <>
                            <Lock className="h-3.5 w-3.5 mr-1" />
                            Cerrar
                          </>
                        ) : (
                          <>
                            <LockOpen className="h-3.5 w-3.5 mr-1" />
                            Reabrir
                          </>
                        )}
                      </Button>

                      {p.status === "closed" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-xs"
                          disabled={updateMutation.isPending}
                          onClick={() =>
                            updateMutation.mutate({
                              id: p.id,
                              patch: {
                                allow_gestor_view_when_closed:
                                  !p.allow_gestor_view_when_closed,
                              },
                            })
                          }
                        >
                          {p.allow_gestor_view_when_closed
                            ? "Ocultar a gestores"
                            : "Permitir consulta"}
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={
                          deleteMutation.isPending || (p.nb_deals ?? 0) > 0
                        }
                        title={
                          (p.nb_deals ?? 0) > 0
                            ? "No se puede eliminar un periodo con procesos"
                            : "Eliminar periodo"
                        }
                        aria-label={`Eliminar periodo ${p.code}`}
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Eliminar el periodo "${p.code}"? Esta acción no se puede deshacer.`,
                            )
                          ) {
                            deleteMutation.mutate(p.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </CanAccess>
  );
};

PeriodsPage.path = "/periods";
