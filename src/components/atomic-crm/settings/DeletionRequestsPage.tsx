import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RotateCcw, ShieldAlert } from "lucide-react";
import { CanAccess, Navigate, useNotify } from "ra-core";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface DeletionRequestRow {
  id: number;
  entity_type: string;
  entity_id: number;
  entity_label: string | null;
  requested_by: number;
  requested_by_name: string;
  requested_by_email: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
}

const ENTITY_LABELS: Record<string, string> = {
  contacts: "Contacto",
  companies: "Empresa",
  deals: "Negocio",
  tasks: "Tarea",
  contact_notes: "Nota de contacto",
  deal_notes: "Nota de negocio",
};

export const DeletionRequestsPage = () => {
  const [statusFilter, setStatusFilter] = useState<
    "pending" | "approved" | "rejected" | "all"
  >("pending");
  const notify = useNotify();
  const queryClient = useQueryClient();

  const { data, isPending, refetch } = useQuery({
    queryKey: ["deletion-requests", statusFilter],
    queryFn: async () => {
      const res = await fetch(`/api/deletion-requests?status=${statusFilter}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(
          body.message || "Error al cargar solicitudes de eliminación.",
        );
      }
      const body = (await res.json()) as { data: DeletionRequestRow[] };
      return body.data;
    },
  });

  const decisionMutation = useMutation({
    mutationFn: async ({
      id,
      decision,
    }: {
      id: number;
      decision: "approve" | "reject";
    }) => {
      const res = await fetch(`/api/deletion-requests/${id}/${decision}`, {
        method: "POST",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo procesar la solicitud.");
      }
      return { decision };
    },
    onSuccess: async ({ decision }) => {
      await queryClient.invalidateQueries();
      await refetch();
      notify(
        decision === "approve"
          ? "Solicitud aprobada: el registro fue eliminado definitivamente."
          : "Solicitud rechazada: el registro volvió a ser visible.",
        { type: "success" },
      );
    },
    onError: (err) => {
      notify(
        err instanceof Error ? err.message : "Error al resolver solicitud",
        {
          type: "error",
        },
      );
    },
  });

  return (
    <CanAccess
      resource="deletion_requests"
      action="list"
      accessDenied={<Navigate to="/access-denied" />}
    >
      <div className="max-w-4xl mx-auto mt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-semibold">
              Solicitudes de eliminación
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {(
              [
                ["pending", "Pendientes"],
                ["approved", "Aprobadas"],
                ["rejected", "Rechazadas"],
                ["all", "Todas"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={statusFilter === key ? "default" : "outline"}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Registros ocultos en espera de decisión del administrador
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isPending ? (
              <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando solicitudes...
              </div>
            ) : !data || data.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay solicitudes en este estado.
              </p>
            ) : (
              <div className="divide-y">
                {data.map((item) => (
                  <div
                    key={item.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline">
                          {ENTITY_LABELS[item.entity_type] ?? item.entity_type}{" "}
                          #{item.entity_id}
                        </Badge>
                        <span className="font-medium">
                          {item.entity_label || `Registro #${item.entity_id}`}
                        </span>
                        <Badge
                          variant={
                            item.status === "pending"
                              ? "secondary"
                              : item.status === "approved"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {item.status === "pending"
                            ? "Pendiente"
                            : item.status === "approved"
                              ? "Aprobada"
                              : "Rechazada"}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Solicitado por <strong>{item.requested_by_name}</strong>{" "}
                        el {new Date(item.created_at).toLocaleString("es-CO")}
                      </p>
                      {item.reason ? (
                        <p className="text-sm">Motivo: {item.reason}</p>
                      ) : null}
                      {item.reviewed_by_name ? (
                        <p className="text-xs text-muted-foreground">
                          Resuelto por {item.reviewed_by_name}
                          {item.reviewed_at
                            ? ` el ${new Date(item.reviewed_at).toLocaleString("es-CO")}`
                            : ""}
                        </p>
                      ) : null}
                    </div>
                    {item.status === "pending" ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={decisionMutation.isPending}
                          onClick={() =>
                            decisionMutation.mutate({
                              id: item.id,
                              decision: "reject",
                            })
                          }
                        >
                          <RotateCcw className="h-4 w-4 mr-1.5" />
                          Rechazar y restaurar
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={decisionMutation.isPending}
                          onClick={() =>
                            decisionMutation.mutate({
                              id: item.id,
                              decision: "approve",
                            })
                          }
                        >
                          <CheckCircle2 className="h-4 w-4 mr-1.5" />
                          Aprobar y eliminar
                        </Button>
                      </div>
                    ) : null}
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

DeletionRequestsPage.path = "/deletion-requests";
