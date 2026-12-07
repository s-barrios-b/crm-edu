import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Plus, X } from "lucide-react";
import {
  useDataProvider,
  useGetList,
  useNotify,
  useRefresh,
  type Identifier,
} from "ra-core";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { findDealLabel } from "../deals/dealUtils";
import { getStageBadgeClassName } from "../misc/stageMilestoneUtils";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import type { Contact, Deal } from "../types";

export const ContactPipelineSection = ({
  contact,
  readOnly = false,
  onNavigateAway,
}: {
  contact: Contact;
  readOnly?: boolean;
  onNavigateAway?: () => void;
}) => {
  const { dealStages, dealCategories, activePeriod } =
    useConfigurationContext();
  const { selectedPeriod, isReadOnlyForUser, isDealReadOnly } =
    usePeriodContext();
  const isSectionReadOnly = readOnly || isReadOnlyForUser;
  const dataProvider = useDataProvider();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const refresh = useRefresh();

  const [updatingDealId, setUpdatingDealId] = useState<Identifier | null>(null);
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const defaultPrograma = String(
    contact.custom_values?.programa_posgrado || "Posgrado CUC",
  );
  const inferCategoryFromProgram = (program: string) => {
    const norm = program
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (norm.includes("doctor")) return "doctorado";
    if (norm.includes("maestr")) return "maestria";
    return dealCategories[0]?.value ?? "maestria";
  };
  const defaultName = `${defaultPrograma} — ${[
    contact.first_name,
    contact.last_name,
  ]
    .filter(Boolean)
    .join(" ")
    .trim()}`;

  const [newDealName, setNewDealName] = useState(defaultName);
  const [newDealStage, setNewDealStage] = useState(
    dealStages[0]?.value ?? "interesado",
  );
  const [newDealCategory, setNewDealCategory] = useState(() =>
    inferCategoryFromProgram(defaultPrograma),
  );

  const {
    data: deals = [],
    isPending,
    refetch,
  } = useGetList<Deal>("deals", {
    filter: {
      "contact_ids@cs": `{${contact.id}}`,
      "archived_at@is": null,
    },
    sort: { field: "updated_at", order: "DESC" },
    pagination: { page: 1, perPage: 20 },
  });

  const invalidateRelated = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["deals"],
        refetchType: "all",
      }),
      queryClient.invalidateQueries({
        queryKey: ["contacts"],
        refetchType: "all",
      }),
      queryClient.invalidateQueries({
        queryKey: ["contacts_summary"],
        refetchType: "all",
      }),
      queryClient.invalidateQueries({
        queryKey: ["contact_notes"],
        refetchType: "all",
      }),
      queryClient.invalidateQueries({
        queryKey: ["deal_notes"],
        refetchType: "all",
      }),
      queryClient.invalidateQueries({
        queryKey: ["activity_log"],
        refetchType: "all",
      }),
      refetch(),
    ]);
    refresh();
  };

  const handleStageChange = async (deal: Deal, nextStage: string) => {
    if (deal.stage === nextStage) return;
    setUpdatingDealId(deal.id);
    try {
      await dataProvider.update("deals", {
        id: deal.id,
        data: { stage: nextStage },
        previousData: deal,
      });
      await invalidateRelated();
      const stageLabel = findDealLabel(dealStages, nextStage) ?? nextStage;
      notify(
        `Etapa actualizada a "${stageLabel}" — hito registrado en Actividades.`,
        { type: "success" },
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar la etapa del embudo.",
        { type: "error" },
      );
    } finally {
      setUpdatingDealId(null);
    }
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDealName.trim()) return;
    setCreating(true);
    try {
      const cohorte = String(contact.custom_values?.cohorte || "").trim();
      const programa = String(
        contact.custom_values?.programa_posgrado || "",
      ).trim();

      await dataProvider.create("deals", {
        data: {
          name: newDealName.trim(),
          company_id: contact.company_id ?? null,
          contact_ids: [contact.id],
          categories: [newDealCategory],
          stage: newDealStage,
          period:
            cohorte ||
            (selectedPeriod && selectedPeriod !== "all"
              ? selectedPeriod
              : (activePeriod ?? "2026-2")),
          sales_id: contact.sales_id,
          custom_values: {
            ...(programa ? { programa_negocio: programa } : {}),
            ...(cohorte ? { cohorte_negocio: cohorte } : {}),
          },
        },
      });
      await invalidateRelated();
      setCreatingOpen(false);
      notify("Proceso creado y agregado al embudo.", { type: "success" });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "No se pudo crear el proceso.",
        { type: "error" },
      );
    } finally {
      setCreating(false);
    }
  };

  if (isPending) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground py-1">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Cargando procesos...
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {deals.length === 0 && !creatingOpen ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Sin proceso activo en el embudo
          </span>
          {!isSectionReadOnly ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs cursor-pointer"
              onClick={() => {
                setNewDealName(defaultName);
                setCreatingOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Nuevo proceso
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          {deals.map((deal) => {
            const isUpdating = updatingDealId === deal.id;
            const dealLocked = isSectionReadOnly || isDealReadOnly(deal);
            return (
              <div
                key={deal.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5"
              >
                <Link
                  to={`/deals/${deal.id}/show`}
                  onClick={onNavigateAway}
                  className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline min-w-0 truncate max-w-[260px]"
                  title={deal.name}
                >
                  <span className="truncate">{deal.name}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                </Link>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isUpdating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  ) : null}
                  {dealLocked ? (
                    <span
                      className={`inline-flex items-center h-7 rounded-md border px-2 text-xs font-semibold opacity-80 ${getStageBadgeClassName(deal.stage)}`}
                      title="Periodo cerrado (solo lectura)"
                    >
                      {findDealLabel(dealStages, deal.stage) ?? deal.stage}
                    </span>
                  ) : (
                    <Select
                      disabled={isUpdating}
                      value={deal.stage}
                      onValueChange={(value) => {
                        if (value) handleStageChange(deal, value);
                      }}
                    >
                      <SelectTrigger
                        aria-label={`Etapa de ${deal.name}`}
                        className={`h-7 w-auto gap-1.5 rounded-md border px-2 text-xs font-semibold shadow-none focus-visible:ring-2 focus-visible:ring-ring/30 ${getStageBadgeClassName(deal.stage)}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-md">
                        {dealStages.map((st) => (
                          <SelectItem
                            key={st.value}
                            value={st.value}
                            className="rounded-md text-xs"
                          >
                            {st.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>
            );
          })}

          {!creatingOpen && !isSectionReadOnly ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => {
                setNewDealName(defaultName);
                setCreatingOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Nuevo proceso
            </Button>
          ) : null}
        </div>
      )}

      {creatingOpen ? (
        <form
          onSubmit={handleCreateDeal}
          className="rounded-md border border-border bg-background p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              Nuevo proceso en el embudo
            </span>
            <button
              type="button"
              onClick={() => setCreatingOpen(false)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Cancelar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <Input
            value={newDealName}
            onChange={(e) => setNewDealName(e.target.value)}
            placeholder="Nombre del proceso / programa"
            className="h-8 text-xs"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select
              value={newDealStage}
              onValueChange={(val) => {
                if (val) setNewDealStage(val);
              }}
            >
              <SelectTrigger className="h-8 rounded-lg border-input bg-background px-2.5 text-xs shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-md">
                {dealStages.map((st) => (
                  <SelectItem
                    key={st.value}
                    value={st.value}
                    className="rounded-md text-xs"
                  >
                    Etapa: {st.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={newDealCategory}
              onValueChange={(val) => {
                if (val) setNewDealCategory(val);
              }}
            >
              <SelectTrigger className="h-8 rounded-lg border-input bg-background px-2.5 text-xs shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-md">
                {dealCategories.map((cat) => (
                  <SelectItem
                    key={cat.value}
                    value={cat.value}
                    className="rounded-md text-xs"
                  >
                    Nivel: {cat.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setCreatingOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={creating}
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
              ) : (
                <Plus className="h-3.5 w-3.5 mr-1" />
              )}
              Crear proceso
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
