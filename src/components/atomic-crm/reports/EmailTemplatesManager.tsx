import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useNotify } from "ra-core";
import { useMemo, useState } from "react";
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
import { RichEmailEditor } from "../contacts/RichEmailEditor";
import { sanitizeEmailHtml } from "../contacts/sanitizeEmailHtml";
import { findDealLabel } from "../deals/dealUtils";
import { useConfigurationContext } from "../root/ConfigurationContext";

export interface EmailTemplateRow {
  id: number;
  name: string;
  stage: string | null;
  subject: string;
  body_html: string;
  created_by: number | null;
  is_shared: boolean;
  updated_at: string;
}

export const EmailTemplatesManager = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const { dealStages } = useConfigurationContext();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [stage, setStage] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [isShared, setIsShared] = useState(true);
  const [stageFilter, setStageFilter] = useState("all");

  const { data: templates = [], isPending } = useQuery({
    queryKey: ["email-templates"],
    queryFn: async () => {
      const res = await fetch("/api/email-templates", {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Error al cargar plantillas");
      const body = (await res.json()) as { data?: EmailTemplateRow[] };
      return body.data ?? [];
    },
  });

  const filteredTemplates = useMemo(() => {
    if (stageFilter === "all") return templates;
    if (stageFilter === "general") return templates.filter((t) => !t.stage);
    return templates.filter((t) => t.stage === stageFilter);
  }, [templates, stageFilter]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setStage("");
    setSubject("");
    setBodyHtml("");
    setIsShared(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const cleanedHtml = sanitizeEmailHtml(bodyHtml).trim();
      if (!name.trim() || !subject.trim() || !cleanedHtml) {
        throw new Error(
          "Nombre, asunto y contenido de la plantilla son obligatorios.",
        );
      }
      const url =
        editingId !== null
          ? `/api/email-templates/${editingId}`
          : "/api/email-templates";
      const method = editingId !== null ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          stage: stage || null,
          subject: subject.trim(),
          body_html: cleanedHtml,
          is_shared: isShared,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo guardar la plantilla.");
      }
      return body;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["email-templates"] });
      notify(
        editingId !== null
          ? "Plantilla actualizada correctamente."
          : "Plantilla creada correctamente.",
        { type: "success" },
      );
      resetForm();
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al guardar.", {
        type: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/email-templates/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo eliminar la plantilla.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["email-templates"] });
      notify("Plantilla eliminada.", { type: "success" });
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : "Error al eliminar.", {
        type: "error",
      });
    },
  });

  const startEdit = (tpl: EmailTemplateRow) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setStage(tpl.stage ?? "");
    setSubject(tpl.subject);
    setBodyHtml(tpl.body_html);
    setIsShared(tpl.is_shared);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {editingId !== null
              ? "Editar plantilla de correo"
              : "Nueva plantilla de correo"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Nombre de la plantilla</Label>
                <Input
                  placeholder="Ej.: Invitación a entrevista de Maestría"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Etapa del embudo</Label>
                <Select
                  value={stage || "__general__"}
                  onValueChange={(val) =>
                    setStage(!val || val === "__general__" ? "" : val)
                  }
                >
                  <SelectTrigger className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl shadow-md">
                    <SelectItem
                      value="__general__"
                      className="rounded-md text-sm"
                    >
                      General (todas las etapas)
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
              <div className="space-y-1.5">
                <Label>Asunto</Label>
                <Input
                  placeholder="Ej.: Entrevista para {{custom.programa_posgrado}}"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>
                Contenido del correo (admite formato enriquecido, tablas y
                variables dinámicas)
              </Label>
              <RichEmailEditor
                value={bodyHtml}
                onChange={setBodyHtml}
                showVariables
                allowHtmlToggle
                minHeightClass="min-h-[180px] max-h-[340px]"
                placeholder="Escribe el contenido del correo o inserta una tabla desde la barra superior..."
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={isShared}
                  onChange={(e) => setIsShared(e.target.checked)}
                />
                Compartir con todos los gestores (solo Admin)
              </label>
              <div className="flex items-center gap-2">
                {editingId !== null ? (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    <X className="h-4 w-4 mr-1" />
                    Cancelar
                  </Button>
                ) : null}
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : editingId !== null ? (
                    <Save className="h-4 w-4 mr-1.5" />
                  ) : (
                    <Plus className="h-4 w-4 mr-1.5" />
                  )}
                  {editingId !== null ? "Guardar cambios" : "Crear plantilla"}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <CardTitle className="text-base">
            Plantillas disponibles ({filteredTemplates.length})
          </CardTitle>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground whitespace-nowrap">
              Filtrar por etapa:
            </Label>
            <Select
              value={stageFilter}
              onValueChange={(val) => {
                if (val) setStageFilter(val);
              }}
            >
              <SelectTrigger className="h-8 w-auto min-w-[160px] rounded-lg border-input bg-background px-2.5 text-xs shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-md">
                <SelectItem value="all" className="rounded-md text-xs">
                  Todas las etapas
                </SelectItem>
                {dealStages.map((st) => (
                  <SelectItem
                    key={st.value}
                    value={st.value}
                    className="rounded-md text-xs"
                  >
                    {st.label}
                  </SelectItem>
                ))}
                <SelectItem value="general" className="rounded-md text-xs">
                  Sin etapa (General)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : filteredTemplates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay plantillas configuradas para esta etapa.
            </p>
          ) : (
            <div className="divide-y">
              {filteredTemplates.map((tpl) => {
                const stageLabel = tpl.stage
                  ? (findDealLabel(dealStages, tpl.stage) ?? tpl.stage)
                  : "General";
                return (
                  <div
                    key={tpl.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm">{tpl.name}</span>
                        <Badge variant="default" className="text-xs">
                          {stageLabel}
                        </Badge>
                        <Badge
                          variant={tpl.is_shared ? "secondary" : "outline"}
                          className="text-xs"
                        >
                          {tpl.is_shared ? "Compartida" : "Personal"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        Asunto: {tpl.subject}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => startEdit(tpl)}
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        aria-label={`Eliminar plantilla ${tpl.name}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Seguro que deseas eliminar la plantilla "${tpl.name}"?`,
                            )
                          ) {
                            deleteMutation.mutate(tpl.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
