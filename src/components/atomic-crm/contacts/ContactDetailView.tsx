import {
  ArrowLeft,
  FileCheck2,
  Flame,
  GraduationCap,
  History,
  Kanban,
  ListChecks,
  Lock,
  Mail,
  Maximize2,
  MessageSquareText,
  Tag as TagIcon,
  UserCheck,
  X,
} from "lucide-react";
import {
  InfiniteListBase,
  RecordRepresentation,
  useShowContext,
  useTranslate,
} from "ra-core";
import { Link } from "react-router";
import { DeleteButton } from "@/components/admin";
import { EditButton } from "@/components/admin/edit-button";
import { ReferenceField } from "@/components/admin/reference-field";
import { ReferenceManyField } from "@/components/admin/reference-many-field";
import { TextField } from "@/components/admin/text-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { CompanyAvatar } from "../companies/CompanyAvatar";
import { AuditHistoryPanel } from "../misc/AuditHistoryPanel";
import { useCustomFields } from "../misc/CustomFieldsInputs";
import { Status } from "../misc/Status";
import { NoteCreate, NotesIterator } from "../notes";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import { AddTask } from "../tasks/AddTask";
import { TasksIterator } from "../tasks/TasksIterator";
import type { Contact } from "../types";
import { Avatar } from "./Avatar";
import { ContactBackgroundInfo } from "./ContactBackgroundInfo";
import { ContactChecklistPanel } from "./ContactChecklistPanel";
import { ContactStatusSelector } from "./ContactInputs";
import { ContactIntegrationsActions } from "./ContactIntegrationsActions";
import { ContactMergeButton } from "./ContactMergeButton";
import { ContactPersonalInfo } from "./ContactPersonalInfo";
import { ContactPipelineSection } from "./ContactPipelineSection";
import { ExportVCardButton } from "./ExportVCardButton";
import { TagsList } from "./TagsList";
import { TagsListEdit } from "./TagsListEdit";
import { useTrackRecentContact } from "./useRecentContacts";

interface ContactDetailViewProps {
  mode: "peek" | "page";
  onClose?: () => void;
}

export const ContactDetailView = ({
  mode,
  onClose,
}: ContactDetailViewProps) => {
  const translate = useTranslate();
  const { record, isPending } = useShowContext<Contact>();
  const { data: customFields } = useCustomFields("contact");
  const { noteStatuses } = useConfigurationContext();
  const { isContactReadOnly } = usePeriodContext();
  useTrackRecentContact();

  if (isPending || !record) {
    return (
      <div className="p-8 space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-full" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        <div className="space-y-3">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-3/4" />
        </div>
      </div>
    );
  }

  const populatedCustomFields = (customFields ?? []).filter((f) => {
    const val = record.custom_values?.[f.key];
    return val !== undefined && val !== null && String(val).trim() !== "";
  });

  const taskCount = record.nb_tasks ?? 0;
  const readOnly = isContactReadOnly(record);
  const statusObj = noteStatuses.find((s) => s.value === record.status);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Notion-style top bar */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-popover/95 backdrop-blur-xs px-4 py-2.5 shrink-0">
        <div className="flex items-center gap-1.5">
          {mode === "peek" ? (
            <Link
              to={`/contacts/${record.id}/show`}
              onClick={onClose}
              title="Abrir en página completa"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Abrir completo</span>
            </Link>
          ) : (
            <Link
              to="/contacts"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a contactos
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {readOnly ? (
            <Badge
              variant="secondary"
              className="gap-1 text-xs border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            >
              <Lock className="h-3 w-3" />
              Solo lectura
            </Badge>
          ) : null}
          {!readOnly ? (
            <EditButton label="resources.contacts.action.edit" />
          ) : null}
          <ExportVCardButton />
          {!readOnly ? <ContactMergeButton /> : null}
          {!readOnly ? (
            <DeleteButton
              className="h-8 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive!"
              size="sm"
              mutationOptions={
                mode === "peek" && onClose ? { onSuccess: onClose } : undefined
              }
            />
          ) : null}
          {mode === "peek" && onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="ml-1"
            >
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Scrollable Notion-style body */}
      <div className="flex-1 overflow-y-auto smooth-scrollbar px-6 sm:px-10 py-6 space-y-6">
        {readOnly ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Este contacto pertenece a un <strong>periodo cerrado</strong>. Los
              gestores solo tienen acceso de consulta y descarga.
            </span>
          </div>
        ) : null}
        {/* Title & identity */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar />
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">
                <RecordRepresentation />
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                {record.title && record.company_id != null
                  ? `${translate("resources.contacts.position_at", {
                      title: record.title,
                    })} `
                  : record.title}
                {record.company_id != null && (
                  <ReferenceField
                    source="company_id"
                    reference="companies"
                    link="show"
                  >
                    <TextField
                      source="name"
                      className="underline hover:text-foreground"
                    />
                  </ReferenceField>
                )}
              </div>
            </div>
          </div>
          {record.company_id != null ? (
            <ReferenceField
              source="company_id"
              reference="companies"
              link="show"
              className="no-underline shrink-0"
            >
              <CompanyAvatar />
            </ReferenceField>
          ) : null}
        </div>

        {/* Notion-style key/value properties */}
        <div className="rounded-lg border border-border/60 bg-muted/15 divide-y divide-border/50 text-sm">
          <PropertyRow
            icon={<Kanban className="h-4 w-4" />}
            label="Etapa del embudo"
          >
            <ContactPipelineSection
              contact={record}
              readOnly={readOnly}
              onNavigateAway={mode === "peek" ? onClose : undefined}
            />
          </PropertyRow>

          <PropertyRow icon={<Flame className="h-4 w-4" />} label="Temperatura">
            <div className="max-w-xs">
              {readOnly ? (
                <div className="inline-flex items-center gap-1.5 text-sm py-0.5">
                  {record.status ? (
                    <>
                      <Status status={record.status} />
                      <span>{statusObj?.label ?? record.status}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
              ) : (
                <ContactStatusSelector />
              )}
            </div>
          </PropertyRow>

          <PropertyRow
            icon={<Mail className="h-4 w-4" />}
            label={translate(
              "resources.contacts.field_categories.personal_info",
            )}
          >
            <ContactPersonalInfo />
          </PropertyRow>

          <PropertyRow
            icon={<TagIcon className="h-4 w-4" />}
            label={translate("resources.tags.name", { smart_count: 2 })}
          >
            {readOnly ? <TagsList /> : <TagsListEdit />}
          </PropertyRow>

          {populatedCustomFields.length > 0 ? (
            <PropertyRow
              icon={<GraduationCap className="h-4 w-4" />}
              label="Posgrado y variables"
            >
              <div className="flex flex-wrap gap-1.5">
                {populatedCustomFields.map((field) => {
                  const raw = record.custom_values?.[field.key];
                  const formatted =
                    typeof raw === "boolean"
                      ? raw
                        ? "Sí"
                        : "No"
                      : String(raw);
                  return (
                    <Badge
                      key={field.key}
                      variant="secondary"
                      className="text-xs font-normal"
                    >
                      <span className="font-medium mr-1">{field.label}:</span>
                      {formatted}
                    </Badge>
                  );
                })}
              </div>
            </PropertyRow>
          ) : null}

          <PropertyRow
            icon={<UserCheck className="h-4 w-4" />}
            label={translate(
              "resources.contacts.field_categories.background_info",
            )}
          >
            <ContactBackgroundInfo />
          </PropertyRow>
        </div>

        {/* Quick actions: Cal.com, Email, WhatsApp */}
        {!readOnly ? (
          <div className="-mt-2">
            <ContactIntegrationsActions />
          </div>
        ) : null}

        <Separator />

        {/* Tabs: Notes, Tasks, Documents, History */}
        <Tabs defaultValue="notes" className="w-full">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="notes" className="gap-1.5">
              <MessageSquareText className="h-3.5 w-3.5" />
              {translate("resources.notes.name", { smart_count: 2 })}
            </TabsTrigger>
            <TabsTrigger value="tasks" className="gap-1.5">
              <ListChecks className="h-3.5 w-3.5" />
              {translate("resources.tasks.name", { smart_count: 2 })}
              {taskCount > 0 ? (
                <Badge variant="secondary" className="ml-1 h-5 px-1.5 text-xs">
                  {taskCount}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="documents" className="gap-1.5">
              <FileCheck2 className="h-3.5 w-3.5" />
              Documentos
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Historial
            </TabsTrigger>
          </TabsList>

          <TabsContent value="notes" className="mt-4">
            <InfiniteListBase
              resource="contact_notes"
              filter={{ contact_id: record.id }}
              sort={{ field: "date", order: "DESC" }}
              perPage={25}
              disableSyncWithLocation
              storeKey={false}
              empty={
                readOnly ? (
                  <p className="text-sm text-muted-foreground py-4">
                    No hay notas registradas en este contacto.
                  </p>
                ) : (
                  <NoteCreate
                    reference="contacts"
                    showStatus
                    className="mt-2"
                  />
                )
              }
            >
              <NotesIterator
                reference="contacts"
                showStatus
                readOnly={readOnly}
              />
            </InfiniteListBase>
          </TabsContent>

          <TabsContent value="tasks" className="mt-4 space-y-4">
            <ReferenceManyField
              target="contact_id"
              reference="tasks"
              sort={{ field: "due_date", order: "ASC" }}
              perPage={1000}
            >
              <TasksIterator readOnly={readOnly} />
            </ReferenceManyField>
            {!readOnly ? <AddTask /> : null}
          </TabsContent>

          <TabsContent value="documents" className="mt-2">
            <ContactChecklistPanel contactId={record.id} readOnly={readOnly} />
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <AuditHistoryPanel entityType="contacts" entityId={record.id} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

const PropertyRow = ({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) => (
  <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1.5 sm:gap-4 px-3.5 py-2.5 items-start">
    <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium pt-0.5">
      <span className="shrink-0 opacity-75">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
    <div className="min-w-0">{children}</div>
  </div>
);
