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
import { type MouseEvent, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router";
import { ReferenceField } from "@/components/admin/reference-field";
import { TextField } from "@/components/admin/text-field";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Mail, Maximize2, Phone, RotateCcw } from "lucide-react";

import { findDealLabel } from "../deals/dealUtils";
import { getStageBadgeClassName } from "../misc/stageMilestoneUtils";
import { Status } from "../misc/Status";
import { formatRelativeDate } from "../misc/RelativeDate";
import { useConfigurationContext } from "../root/ConfigurationContext";
import type { Contact } from "../types";
import { Avatar } from "./Avatar";
import { TagsList } from "./TagsList";

export const ContactListContent = ({
  onSelectContact,
}: {
  onSelectContact?: (id: Identifier) => void;
}) => {
  const translate = useTranslate();
  const {
    data: contacts,
    error,
    isPending,
    onToggleItem,
    onSelect,
    selectedIds,
  } = useListContext<Contact>();
  const lastSelected = useRef<Identifier | null>(null);

  // Handle shift+click to select a range of rows
  const handleToggleItem = useCallback(
    (id: Identifier, event: MouseEvent) => {
      if (!contacts) return;

      const ids = contacts.map((contact) => contact.id);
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
    [contacts, selectedIds, onSelect, onToggleItem],
  );

  if (isPending) {
    return <Skeleton className="w-full h-9" />;
  }

  if (error) {
    return null;
  }

  const allVisibleIds = contacts.map((c) => c.id);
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

  if (contacts.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        {translate("resources.contacts.empty.title", {})}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto smooth-scrollbar">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
            <th className="w-10 px-3 py-2.5 text-center">
              <Checkbox
                className="cursor-pointer"
                checked={allSelected}
                onCheckedChange={handleToggleAll}
                aria-label="Seleccionar todos"
              />
            </th>
            <th className="px-3 py-2.5 min-w-[210px]">Contacto</th>
            <th className="px-3 py-2.5 min-w-[165px]">Etapa del embudo</th>
            <th className="px-3 py-2.5 min-w-[185px]">Correo / Teléfono</th>
            <th className="px-3 py-2.5 min-w-[175px]">Programa / Cohorte</th>
            <th className="px-3 py-2.5 min-w-[130px]">Institución</th>
            <th className="px-3 py-2.5 min-w-[140px]">
              Temperatura / Etiquetas
            </th>
            <th className="px-3 py-2.5 text-center w-20">Tareas</th>
            <th className="px-3 py-2.5 text-right min-w-[125px]">
              Última actividad
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {contacts.map((contact) => (
            <RecordContextProvider key={contact.id} value={contact}>
              <ContactTableRow
                contact={contact}
                handleToggleItem={handleToggleItem}
                onSelectContact={onSelectContact}
              />
            </RecordContextProvider>
          ))}
        </tbody>
      </table>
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

  const lastActivity = contact.last_seen
    ? formatRelativeDate(contact.last_seen, locale)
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
      contact.custom_values?.nivel_posgrado ||
      "",
  ).trim();
  const cohorte = String(contact.custom_values?.cohorte || "").trim();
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
            {contact.title ? (
              <p className="text-xs text-muted-foreground truncate max-w-[210px]">
                {contact.title}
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
            Sin postulación
          </span>
        )}
      </td>

      <td className="px-3 py-2.5">
        <div className="space-y-0.5 text-xs">
          {primaryEmail ? (
            <div className="flex items-center gap-1.5 text-foreground truncate max-w-[210px]">
              <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="truncate">{primaryEmail}</span>
            </div>
          ) : null}
          {primaryPhone ? (
            <div className="flex items-center gap-1.5 text-muted-foreground truncate max-w-[210px]">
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
        {programa || cohorte ? (
          <div className="space-y-1">
            {programa ? (
              <p className="text-xs font-medium truncate max-w-[200px]">
                {programa}
              </p>
            ) : null}
            {cohorte ? (
              <Badge variant="outline" className="text-[11px] font-normal">
                {cohorte}
              </Badge>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>

      <td className="px-3 py-2.5 text-xs text-muted-foreground">
        {contact.company_id != null ? (
          <ReferenceField
            source="company_id"
            reference="companies"
            link={false}
          >
            <TextField source="name" className="truncate max-w-[150px] block" />
          </ReferenceField>
        ) : (
          "—"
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
          <Badge variant="secondary" className="text-xs">
            {contact.nb_tasks}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>

      <td className="px-3 py-2.5 text-right text-xs text-muted-foreground whitespace-nowrap">
        {contact.last_seen ? (
          <span title={contact.last_seen}>{lastActivity}</span>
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
