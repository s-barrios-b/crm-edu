import { difference, union } from "lodash";
import {
  type Identifier,
  RecordContextProvider,
  RecordRepresentation,
  useListContext,
  useLocaleState,
  useTimeout,
  useTranslate,
} from "ra-core";
import { type MouseEvent, useCallback, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ReferenceField } from "@/components/admin/reference-field";
import { TextField } from "@/components/admin/text-field";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Filter, Mail, Maximize2, Phone, RotateCcw, X } from "lucide-react";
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

import { findDealLabel } from "../deals/dealUtils";
import { ExcelColumnFilter } from "../misc/ExcelColumnFilter";
import { getStageBadgeClassName } from "../misc/stageMilestoneUtils";
import { Status } from "../misc/Status";
import { formatRelativeDate } from "../misc/RelativeDate";
import { useConfigurationContext } from "../root/ConfigurationContext";
import type { Contact } from "../types";
import { Avatar } from "./Avatar";
import { TagsList } from "./TagsList";

type ContactSortColumn =
  | "name"
  | "stage"
  | "contactInfo"
  | "program"
  | "status"
  | "tasks"
  | "lastModified";

const CONTACT_COLUMN_LABELS: Record<ContactSortColumn, string> = {
  name: "Nombre",
  stage: "Etapa",
  contactInfo: "Correo / Teléfono",
  program: "Programa",
  status: "Temperatura",
  tasks: "Tareas",
  lastModified: "Última modificación",
};

function getContactFullName(contact: Contact): string {
  return `${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim();
}

function getContactProgram(contact: Contact): string {
  return String(
    contact.custom_values?.programa_posgrado ||
      contact.latest_deal_program ||
      "",
  ).trim();
}

function getContactInfo(contact: Contact): string {
  return (
    contact.email_jsonb?.[0]?.email ||
    contact.phone_jsonb?.[0]?.number ||
    ""
  ).trim();
}

export const ContactListContent = ({
  onSelectContact,
}: {
  onSelectContact?: (id: Identifier) => void;
}) => {
  const translate = useTranslate();
  const { dealStages, noteStatuses } = useConfigurationContext();
  const {
    data: contacts,
    error,
    isPending,
    onToggleItem,
    onSelect,
    selectedIds,
  } = useListContext<Contact>();
  const lastSelected = useRef<Identifier | null>(null);

  const [sortCriteria, setSortCriteria] = useState<
    SortCriterion<ContactSortColumn>[]
  >([]);
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [selectedTaskBuckets, setSelectedTaskBuckets] = useState<string[]>([]);

  const getStageDisplay = useCallback(
    (contact: Contact) =>
      contact.latest_deal_stage
        ? (findDealLabel(dealStages, contact.latest_deal_stage) ??
          contact.latest_deal_stage)
        : "Sin proceso",
    [dealStages],
  );

  const getStatusDisplay = useCallback(
    (contact: Contact) => {
      if (!contact.status) return "Sin temperatura";
      const found = noteStatuses.find((s) => s.value === contact.status);
      return found?.label ?? contact.status;
    },
    [noteStatuses],
  );

  const getTaskBucket = useCallback(
    (contact: Contact) => (contact.nb_tasks ? "Con tareas" : "Sin tareas"),
    [],
  );

  const safeContacts = useMemo(() => contacts ?? [], [contacts]);

  const stageOptions = useMemo(
    () => countOptions(safeContacts.map(getStageDisplay)),
    [safeContacts, getStageDisplay],
  );
  const programOptions = useMemo(
    () =>
      countOptions(
        safeContacts.map((c) => getContactProgram(c) || "Sin programa"),
      ),
    [safeContacts],
  );
  const statusOptions = useMemo(
    () => countOptions(safeContacts.map(getStatusDisplay)),
    [safeContacts, getStatusDisplay],
  );
  const taskOptions = useMemo(
    () => countOptions(safeContacts.map(getTaskBucket)),
    [safeContacts, getTaskBucket],
  );

  const visibleContacts = useMemo(() => {
    const filtered = safeContacts.filter((contact) => {
      if (
        selectedStages.length > 0 &&
        !selectedStages.includes(getStageDisplay(contact))
      ) {
        return false;
      }
      if (
        selectedPrograms.length > 0 &&
        !selectedPrograms.includes(getContactProgram(contact) || "Sin programa")
      ) {
        return false;
      }
      if (
        selectedStatuses.length > 0 &&
        !selectedStatuses.includes(getStatusDisplay(contact))
      ) {
        return false;
      }
      if (
        selectedTaskBuckets.length > 0 &&
        !selectedTaskBuckets.includes(getTaskBucket(contact))
      ) {
        return false;
      }
      return true;
    });

    if (sortCriteria.length === 0) return filtered;

    return sortByCriteria(
      filtered,
      sortCriteria,
      (a, b, col, dir) => {
        const factor = dir === "asc" ? 1 : -1;
        switch (col) {
          case "name":
            return compareTextOrNull(
              getContactFullName(a),
              getContactFullName(b),
              false,
              dir,
            );
          case "stage":
            return compareTextOrNull(
              a.latest_deal_stage ? getStageDisplay(a) : null,
              b.latest_deal_stage ? getStageDisplay(b) : null,
              false,
              dir,
            );
          case "contactInfo":
            return compareTextOrNull(
              getContactInfo(a),
              getContactInfo(b),
              false,
              dir,
            );
          case "program":
            return compareTextOrNull(
              getContactProgram(a),
              getContactProgram(b),
              false,
              dir,
            );
          case "status":
            return compareTextOrNull(
              a.status ? getStatusDisplay(a) : null,
              b.status ? getStatusDisplay(b) : null,
              false,
              dir,
            );
          case "tasks":
            return ((a.nb_tasks ?? 0) - (b.nb_tasks ?? 0)) * factor;
          case "lastModified": {
            const aTime = Date.parse(a.last_modified_at || a.last_seen || "");
            const bTime = Date.parse(b.last_modified_at || b.last_seen || "");
            const aMissing = Number.isNaN(aTime);
            const bMissing = Number.isNaN(bTime);
            if (aMissing && bMissing) return 0;
            if (aMissing) return 1;
            if (bMissing) return -1;
            return (aTime - bTime) * factor;
          }
        }
      },
      (a, b) =>
        getContactFullName(a).localeCompare(getContactFullName(b), "es"),
    );
  }, [
    safeContacts,
    selectedStages,
    selectedPrograms,
    selectedStatuses,
    selectedTaskBuckets,
    sortCriteria,
    getStageDisplay,
    getStatusDisplay,
    getTaskBucket,
  ]);

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (selectedStages.length > 0) {
      chips.push({
        key: "stage",
        label:
          selectedStages.length <= 2
            ? `Etapa: ${selectedStages.join(", ")}`
            : `Etapa: ${selectedStages.length} seleccionadas`,
        clear: () => setSelectedStages([]),
      });
    }
    if (selectedPrograms.length > 0) {
      chips.push({
        key: "program",
        label:
          selectedPrograms.length <= 2
            ? `Programa: ${selectedPrograms.join(", ")}`
            : `Programa: ${selectedPrograms.length} seleccionados`,
        clear: () => setSelectedPrograms([]),
      });
    }
    if (selectedStatuses.length > 0) {
      chips.push({
        key: "status",
        label: `Temperatura: ${selectedStatuses.join(", ")}`,
        clear: () => setSelectedStatuses([]),
      });
    }
    if (selectedTaskBuckets.length > 0) {
      chips.push({
        key: "tasks",
        label: `Tareas: ${selectedTaskBuckets.join(", ")}`,
        clear: () => setSelectedTaskBuckets([]),
      });
    }
    return chips;
  }, [selectedStages, selectedPrograms, selectedStatuses, selectedTaskBuckets]);

  const hasTableControls =
    sortCriteria.length > 0 || activeFilterChips.length > 0;

  const clearAllTableControls = () => {
    setSortCriteria([]);
    setSelectedStages([]);
    setSelectedPrograms([]);
    setSelectedStatuses([]);
    setSelectedTaskBuckets([]);
  };

  const sortProps = (col: ContactSortColumn) => {
    const state = getSortState(sortCriteria, col);
    return {
      activeSort: state.dir,
      sortPriority: state.priority,
      onSort: (dir: SortDirection) =>
        setSortCriteria((prev) => updateMultiSort(prev, col, dir)),
      onClearSort: () => setSortCriteria((prev) => removeMultiSort(prev, col)),
    };
  };

  // Handle shift+click to select a range of rows
  const handleToggleItem = useCallback(
    (id: Identifier, event: MouseEvent) => {
      if (visibleContacts.length === 0) return;

      const ids = visibleContacts.map((contact) => contact.id);
      const lastSelectedIndex = lastSelected.current
        ? ids.indexOf(lastSelected.current)
        : -1;

      if (event.shiftKey && lastSelectedIndex !== -1) {
        const index = ids.indexOf(id);
        const idsBetweenSelections = ids.slice(
          Math.min(lastSelectedIndex, index),
          Math.max(lastSelectedIndex, index) + 1,
        );

        const isClickedItemSelected = selectedIds?.includes(id);
        const newSelectedIds = isClickedItemSelected
          ? difference(selectedIds, idsBetweenSelections)
          : union(selectedIds, idsBetweenSelections);

        onSelect?.(newSelectedIds);
      } else {
        onToggleItem(id);
      }

      lastSelected.current = id;
    },
    [visibleContacts, selectedIds, onSelect, onToggleItem],
  );

  if (isPending) {
    return <Skeleton className="w-full h-9" />;
  }

  if (error) {
    return null;
  }

  const allVisibleIds = visibleContacts.map((c) => c.id);
  const allSelected =
    allVisibleIds.length > 0 &&
    allVisibleIds.every((id) => selectedIds.includes(id));

  const handleToggleAll = () => {
    if (allSelected) {
      onSelect?.(difference(selectedIds, allVisibleIds));
    } else {
      onSelect?.(union(selectedIds, allVisibleIds));
    }
  };

  if (safeContacts.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        {translate("resources.contacts.empty.title", {})}
      </div>
    );
  }

  return (
    <div className="w-full">
      {hasTableControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-medium text-muted-foreground mr-1">
              <Filter className="h-3.5 w-3.5 text-primary" />
              <span>
                Mostrando{" "}
                <strong className="text-foreground tabular-nums">
                  {visibleContacts.length}
                </strong>{" "}
                de{" "}
                <strong className="text-foreground tabular-nums">
                  {safeContacts.length}
                </strong>
              </span>
            </span>

            {sortCriteria.map((c, idx) => (
              <span
                key={`sort-${c.col}`}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background px-2 py-0.5 text-xs font-medium text-primary"
              >
                <span className="tabular-nums">
                  {idx + 1}. {CONTACT_COLUMN_LABELS[c.col]}{" "}
                  {c.dir === "asc" ? "↑" : "↓"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSortCriteria((prev) => removeMultiSort(prev, c.col))
                  }
                  aria-label={`Quitar orden ${CONTACT_COLUMN_LABELS[c.col]}`}
                  className="rounded-full p-0.5 hover:bg-primary hover:text-primary-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {activeFilterChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.clear}
                  aria-label={`Quitar filtro ${chip.key}`}
                  className="rounded-full p-0.5 hover:bg-primary hover:text-primary-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={clearAllTableControls}
            className="inline-flex items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary hover:text-primary-foreground transition-colors duration-150 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Limpiar todo</span>
          </button>
        </div>
      )}

      <div className="w-full overflow-x-auto smooth-scrollbar">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
              <th className="w-10 px-3 py-2 text-center">
                <Checkbox
                  className="cursor-pointer"
                  checked={allSelected}
                  onCheckedChange={handleToggleAll}
                  aria-label="Seleccionar todos"
                />
              </th>
              <th className="px-2 py-2 min-w-[200px]">
                <ExcelColumnFilter title="Nombre" {...sortProps("name")} />
              </th>
              <th className="px-2 py-2 min-w-[150px]">
                <ExcelColumnFilter
                  title="Etapa"
                  {...sortProps("stage")}
                  options={stageOptions}
                  selected={selectedStages}
                  onApplyFilter={setSelectedStages}
                />
              </th>
              <th className="px-2 py-2 min-w-[185px]">
                <ExcelColumnFilter
                  title="Correo / Teléfono"
                  {...sortProps("contactInfo")}
                />
              </th>
              <th className="px-2 py-2 min-w-[175px]">
                <ExcelColumnFilter
                  title="Programa"
                  {...sortProps("program")}
                  options={programOptions}
                  selected={selectedPrograms}
                  onApplyFilter={setSelectedPrograms}
                />
              </th>
              <th className="px-2 py-2 min-w-[140px]">
                <ExcelColumnFilter
                  title="Temperatura"
                  {...sortProps("status")}
                  options={statusOptions}
                  selected={selectedStatuses}
                  onApplyFilter={setSelectedStatuses}
                />
              </th>
              <th className="px-2 py-2 text-center w-24">
                <ExcelColumnFilter
                  title="Tareas"
                  numeric
                  {...sortProps("tasks")}
                  options={taskOptions}
                  selected={selectedTaskBuckets}
                  onApplyFilter={setSelectedTaskBuckets}
                  alignRight
                />
              </th>
              <th className="px-2 py-2 text-right min-w-[175px]">
                <ExcelColumnFilter
                  title="Última modificación"
                  {...sortProps("lastModified")}
                  alignRight
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {visibleContacts.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  <p>
                    No hay contactos que coincidan con los filtros de columna.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearAllTableControls}
                    className="mt-3"
                  >
                    Limpiar filtros de columna
                  </Button>
                </td>
              </tr>
            ) : (
              visibleContacts.map((contact) => (
                <RecordContextProvider key={contact.id} value={contact}>
                  <ContactTableRow
                    contact={contact}
                    handleToggleItem={handleToggleItem}
                    onSelectContact={onSelectContact}
                  />
                </RecordContextProvider>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const ContactTableRow = ({
  contact,
  handleToggleItem,
  onSelectContact,
}: {
  contact: Contact;
  handleToggleItem: (id: Identifier, event: MouseEvent) => void;
  onSelectContact?: (id: Identifier) => void;
}) => {
  const navigate = useNavigate();
  const [locale = "es"] = useLocaleState();
  const { selectedIds } = useListContext<Contact>();
  const { dealStages, noteStatuses } = useConfigurationContext();

  const lastModifiedDate = contact.last_modified_at || contact.last_seen;
  const lastActivity = lastModifiedDate
    ? formatRelativeDate(lastModifiedDate, locale)
    : null;
  const stageLabel = contact.latest_deal_stage
    ? (findDealLabel(dealStages, contact.latest_deal_stage) ??
      contact.latest_deal_stage)
    : null;
  const extraDealsCount = Math.max(0, (contact.nb_deals ?? 0) - 1);
  const primaryEmail = contact.email_jsonb?.[0]?.email || "";
  const primaryPhone = contact.phone_jsonb?.[0]?.number || "";
  const programa = String(
    contact.custom_values?.programa_posgrado ||
      contact.latest_deal_program ||
      "",
  ).trim();
  const statusObj = noteStatuses.find((s) => s.value === contact.status);
  const isSelected = selectedIds.includes(contact.id);

  const handleOpenContact = () => {
    if (onSelectContact) {
      onSelectContact(contact.id);
    } else {
      navigate(`/contacts/${contact.id}/show`);
    }
  };

  return (
    <tr
      onClick={handleOpenContact}
      className={`group cursor-pointer transition-colors hover:bg-muted/50 ${
        isSelected ? "bg-muted/30" : ""
      }`}
    >
      <td
        className="px-3 py-2.5 text-center"
        onClick={(e) => {
          e.stopPropagation();
          handleToggleItem(contact.id, e);
        }}
      >
        <Checkbox className="cursor-pointer" checked={isSelected} />
      </td>

      <td className="px-3 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-medium truncate">
                {`${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim() ||
                  "Sin nombre"}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <Maximize2 className="h-2.5 w-2.5" />
                Abrir
              </span>
            </div>
            {contact.company_name || contact.title ? (
              <p className="text-xs text-muted-foreground truncate max-w-[210px]">
                {contact.company_name || contact.title}
              </p>
            ) : null}
          </div>
        </div>
      </td>

      <td className="px-3 py-2.5">
        {stageLabel ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getStageBadgeClassName(contact.latest_deal_stage)}`}
              title={contact.latest_deal_name ?? stageLabel}
            >
              {stageLabel}
            </span>
            {extraDealsCount > 0 ? (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                +{extraDealsCount}
              </Badge>
            ) : null}
          </div>
        ) : (
          <span className="inline-flex items-center rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground">
            Sin proceso
          </span>
        )}
      </td>

      <td className="px-3 py-2.5">
        <div className="space-y-0.5 text-xs">
          {primaryEmail ? (
            <div
              className="flex items-center gap-1.5 text-foreground truncate max-w-[210px]"
              title={primaryEmail}
            >
              <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="truncate">{primaryEmail}</span>
            </div>
          ) : null}
          {primaryPhone ? (
            <div
              className="flex items-center gap-1.5 text-muted-foreground truncate max-w-[210px]"
              title={primaryPhone}
            >
              <Phone className="h-3 w-3 shrink-0" />
              <span className="truncate">{primaryPhone}</span>
            </div>
          ) : null}
          {!primaryEmail && !primaryPhone ? (
            <span className="text-muted-foreground">—</span>
          ) : null}
        </div>
      </td>

      <td className="px-3 py-2.5">
        {programa ? (
          <p
            className="text-xs font-medium truncate max-w-[200px]"
            title={programa}
          >
            {programa}
          </p>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>

      <td className="px-3 py-2.5">
        <div className="flex flex-col gap-1">
          {contact.status ? (
            <div className="inline-flex items-center gap-1.5 text-xs">
              <Status status={contact.status} />
              <span className="text-muted-foreground">
                {statusObj?.label ?? contact.status}
              </span>
            </div>
          ) : null}
          <TagsList />
        </div>
      </td>

      <td className="px-3 py-2.5 text-center">
        {contact.nb_tasks ? (
          <Badge variant="secondary" className="text-xs tabular-nums">
            {contact.nb_tasks}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>

      <td className="px-3 py-2.5 text-right text-xs text-muted-foreground">
        {lastActivity ? (
          <div className="flex flex-col items-end">
            <span title={lastModifiedDate ?? undefined}>{lastActivity}</span>
            {contact.last_modified_by_name ? (
              <span className="text-[11px] text-muted-foreground/80 truncate max-w-[155px]">
                {contact.last_modified_by_name}
              </span>
            ) : null}
          </div>
        ) : (
          "—"
        )}
      </td>
    </tr>
  );
};

export const ContactListContentMobile = () => {
  const translate = useTranslate();
  const {
    data: contacts,
    error,
    isPending,
    refetch,
  } = useListContext<Contact>();
  const oneSecondHasPassed = useTimeout(1000);

  if (isPending) {
    if (!oneSecondHasPassed) {
      return null;
    }
    return (
      <>
        {[...Array(5)].map((_, index) => (
          <div
            key={index}
            className="flex flex-row items-center py-2 hover:bg-muted transition-colors first:rounded-t-xl last:rounded-b-xl"
          >
            <div className="flex flex-row gap-4 items-center mr-4">
              <Skeleton className="w-10 h-10 rounded-full" />
            </div>
            <div className="flex-1 min-w-0">
              <Skeleton className="w-32 h-5 mb-2" />
              <Skeleton className="w-48 h-4" />
            </div>
          </div>
        ))}
      </>
    );
  }

  if (error && !contacts) {
    return (
      <div className="p-4">
        <div className="text-center text-muted-foreground mb-4">
          {translate("resources.contacts.list.error_loading")}
        </div>
        <div className="text-center mt-2">
          <Button
            onClick={() => {
              refetch();
            }}
          >
            <RotateCcw />
            {translate("crm.common.retry")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="md:divide-y">
      {contacts.map((contact) => (
        <RecordContextProvider key={contact.id} value={contact}>
          <ContactItemContentMobile contact={contact} />
        </RecordContextProvider>
      ))}
      {contacts.length === 0 && (
        <div className="p-4">
          <div className="text-muted-foreground">
            {translate("resources.contacts.empty.title")}
          </div>
        </div>
      )}
    </div>
  );
};

const ContactItemContentMobile = ({ contact }: { contact: Contact }) => {
  const translate = useTranslate();
  return (
    <Link
      to={`/contacts/${contact.id}/show`}
      className="flex flex-row gap-4 items-center py-2 hover:bg-muted transition-colors"
    >
      <Avatar />
      <div className="flex flex-col grow justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex justify-between">
            <div className="font-medium">
              <RecordRepresentation />
            </div>
            <Status status={contact.status} />
          </div>
          <div className="text-sm text-muted-foreground">
            <div className="flex flex-col gap-1">
              <span>
                {contact.title && contact.company_id != null
                  ? `${translate("resources.contacts.position_at", {
                      title: contact.title,
                    })} `
                  : contact.title}
                {contact.company_id != null && (
                  <ReferenceField
                    source="company_id"
                    reference="companies"
                    link={false}
                  >
                    <TextField source="name" />
                  </ReferenceField>
                )}
              </span>
              {contact.nb_tasks ? (
                <span>
                  {translate("crm.common.task_count", {
                    smart_count: contact.nb_tasks,
                  })}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
};
