import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useNotify } from "ra-core";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface EmailTemplateRow {
  id: number;
  name: string;
  subject: string;
  body_html: string;
  created_by: number | null;
  is_shared: boolean;
  updated_at: string;
}

export const EmailTemplatesManager = () => {
  const notify = useNotify();
  const queryClient = useQueryClient();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [isShared, setIsShared] = useState(true);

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

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSubject("");
    setBodyHtml("");
    setIsShared(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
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
          subject: subject.trim(),
          body_html: bodyHtml.trim(),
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
              ? "Editar plantilla de correo / WhatsApp"
              : "Nueva plantilla de correo / WhatsApp"}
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                Contenido (soporta{" "}
                <code className="text-xs">{"{{first_name}}"}</code>,{" "}
                <code className="text-xs">{"{{company}}"}</code>,{" "}
                <code className="text-xs">
                  {"{{custom.programa_posgrado}}"}
                </code>
                , <code className="text-xs">{"{{custom.cohorte}}"}</code>)
              </Label>
              <Textarea
                rows={4}
                placeholder="<p>Hola {{first_name}}, ...</p>"
                value={bodyHtml}
                onChange={(e) => setBodyHtml(e.target.value)}
                required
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
        <CardHeader>
          <CardTitle className="text-base">Plantillas disponibles</CardTitle>
        </CardHeader>
        <CardContent>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay plantillas configuradas.
            </p>
          ) : (
            <div className="divide-y">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{tpl.name}</span>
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
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(tpl.id)}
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
  );
};
