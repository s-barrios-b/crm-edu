import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Circle,
  Download,
  FileCheck2,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
} from "lucide-react";
import { useNotify, type Identifier } from "ra-core";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { neonQueuedFetch } from "../providers/neon/requestQueue";

interface ChecklistItem {
  item_key: string;
  label: string;
  completed: boolean;
  attachment_key: string | null;
  attachment_title: string | null;
  attachment_url: string | null;
  updated_by: number | null;
  updated_at: string | null;
}

interface ChecklistSummary {
  contactId: number;
  items: ChecklistItem[];
  completedCount: number;
  totalCount: number;
  progressPercent: number;
}

interface TogglePayload {
  itemKey: string;
  label?: string;
  completed?: boolean;
  attachmentKey?: string | null;
  attachmentTitle?: string | null;
  removeAttachment?: boolean;
}

export const ContactChecklistPanel = ({
  contactId,
  readOnly = false,
}: {
  contactId: Identifier;
  readOnly?: boolean;
}) => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["applicant-checklist", contactId],
    queryFn: async () => {
      const res = await neonQueuedFetch(
        `/api/checklist?contactId=${encodeURIComponent(String(contactId))}`,
        { credentials: "include" },
      );
      if (!res.ok)
        throw new Error("No se pudo cargar el checklist documental.");
      const body = (await res.json()) as { data: ChecklistSummary };
      return body.data;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (payload: TogglePayload) => {
      const res = await neonQueuedFetch("/api/checklist/toggle", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId,
          ...payload,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        data?: ChecklistSummary;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(body.message || "No se pudo actualizar el requisito.");
      }
      return body.data;
    },
    onSuccess: (updated) => {
      if (updated) {
        queryClient.setQueryData(["applicant-checklist", contactId], updated);
      } else {
        queryClient.invalidateQueries({
          queryKey: ["applicant-checklist", contactId],
        });
      }
    },
    onError: (err) => {
      notify(
        err instanceof Error ? err.message : "Error al actualizar requisito.",
        { type: "error" },
      );
    },
  });

  const handleFileUpload = async (item: ChecklistItem, file: File) => {
    setUploadingKey(item.item_key);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadRes = await neonQueuedFetch("/api/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const uploadBody = (await uploadRes.json().catch(() => ({}))) as {
        path?: string;
        src?: string;
        title?: string;
        message?: string;
      };
      if (!uploadRes.ok) {
        throw new Error(uploadBody.message || "No se pudo subir el documento.");
      }

      const attachmentKey = uploadBody.src?.startsWith("data:")
        ? uploadBody.src
        : uploadBody.path || uploadBody.src || null;

      await toggleMutation.mutateAsync({
        itemKey: item.item_key,
        label: item.label,
        completed: true,
        attachmentKey,
        attachmentTitle: uploadBody.title || file.name,
      });

      notify(`Documento "${file.name}" adjuntado a ${item.label}.`, {
        type: "success",
      });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Error al adjuntar documento.",
        { type: "error" },
      );
    } finally {
      setUploadingKey(null);
    }
  };

  if (isPending) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando checklist documental...
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
        <span>No se pudo cargar el checklist documental.</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void refetch()}
        >
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">
              Avance documental de Posgrado
            </span>
          </div>
          <Badge
            variant={data.progressPercent === 100 ? "default" : "secondary"}
            className="text-xs tabular-nums"
          >
            {data.completedCount}/{data.totalCount} ({data.progressPercent}%)
          </Badge>
        </div>
        <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full w-full origin-left bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, data.progressPercent / 100))})`,
            }}
          />
        </div>
      </div>

      <div className="divide-y rounded-lg border">
        {data.items.map((item) => {
          const isUploading = uploadingKey === item.item_key;
          const inputId = `checklist-upload-${contactId}-${item.item_key}`;
          return (
            <div
              key={item.item_key}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  disabled={readOnly || toggleMutation.isPending}
                  onClick={() => {
                    if (readOnly) return;
                    toggleMutation.mutate({
                      itemKey: item.item_key,
                      label: item.label,
                      completed: !item.completed,
                    });
                  }}
                  className={`mt-0.5 text-primary shrink-0 ${
                    readOnly
                      ? "opacity-70 cursor-not-allowed"
                      : "hover:opacity-80 cursor-pointer"
                  }`}
                  aria-label={`Marcar ${item.label}`}
                >
                  {item.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <Circle className="h-5 w-5 text-muted-foreground" />
                  )}
                </button>
                <div className="min-w-0 space-y-1">
                  <p
                    className={`text-sm font-medium ${
                      item.completed ? "line-through text-muted-foreground" : ""
                    }`}
                  >
                    {item.label}
                  </p>
                  {item.attachment_title && item.attachment_url ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Paperclip className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[240px]">
                        {item.attachment_title}
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Sin archivo adjunto
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                {item.attachment_url ? (
                  <>
                    <a
                      href={item.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={item.attachment_title || undefined}
                      className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                    {!readOnly ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-destructive"
                        title="Quitar archivo adjunto"
                        disabled={toggleMutation.isPending}
                        onClick={() =>
                          toggleMutation.mutate({
                            itemKey: item.item_key,
                            label: item.label,
                            completed: item.completed,
                            removeAttachment: true,
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </>
                ) : null}

                {!readOnly ? (
                  <>
                    <label
                      htmlFor={inputId}
                      className={`inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium cursor-pointer hover:bg-accent ${
                        isUploading ? "opacity-60 pointer-events-none" : ""
                      }`}
                    >
                      {isUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {item.attachment_url ? "Reemplazar" : "Subir archivo"}
                    </label>
                    <input
                      id={inputId}
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) {
                          void handleFileUpload(item, file);
                        }
                      }}
                    />
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
