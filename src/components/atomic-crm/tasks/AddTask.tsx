import { ArrowRight, Plus, Sparkles } from "lucide-react";
import {
  CreateBase,
  Form,
  useDataProvider,
  useGetIdentity,
  useGetList,
  useGetRecordRepresentation,
  useNotify,
  useRecordContext,
  useTranslate,
  useUpdate,
} from "ra-core";
import { useState } from "react";
import { SaveButton } from "@/components/admin/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { Contact, Deal } from "../types";
import { getNextStepSuggestion } from "./nextStepSuggestions";
import { TaskFormContent } from "./TaskFormContent";

export const AddTask = ({
  selectContact,
  display = "chip",
  showNextStepSuggestion = true,
}: {
  selectContact?: boolean;
  display?: "chip" | "icon";
  showNextStepSuggestion?: boolean;
}) => {
  const { identity } = useGetIdentity();
  const dataProvider = useDataProvider();
  const [update] = useUpdate();
  const notify = useNotify();
  const translate = useTranslate();
  const contact = useRecordContext<Contact>();
  const [open, setOpen] = useState(false);
  // Set once per opening: a new due_date on each render would make ra-core
  // reset the form, wiping what the user already typed.
  const [draftTask, setDraftTask] = useState<{
    due_date?: string;
    text?: string;
    type?: string;
  }>({});

  const shouldQueryDeals =
    !selectContact &&
    Boolean(contact?.id) &&
    !contact?.latest_deal_stage &&
    display === "chip";

  const { data: contactDeals = [] } = useGetList<Deal>(
    "deals",
    {
      filter: contact?.id
        ? {
            "contact_ids@cs": `{${contact.id}}`,
            "archived_at@is": null,
          }
        : undefined,
      sort: { field: "updated_at", order: "DESC" },
      pagination: { page: 1, perPage: 20 },
    },
    { enabled: shouldQueryDeals },
  );

  const activeStage =
    contact?.latest_deal_stage ??
    contactDeals.find((d) => d.stage !== "perdido")?.stage ??
    contactDeals[0]?.stage ??
    null;

  const suggestion = getNextStepSuggestion(activeStage);

  const buildDefaultDueDate = () =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const handleOpen = (prefillSuggested = true) => {
    setDraftTask({
      due_date: prefillSuggested
        ? buildDefaultDueDate()
        : new Date().toISOString(),
      text: prefillSuggested ? suggestion.text : "",
      type: prefillSuggested ? suggestion.defaultType : "call",
    });
    setOpen(true);
  };
  const getContactRepresentation = useGetRecordRepresentation("contacts");

  const handleSuccess = async (data: any) => {
    setOpen(false);
    const contactRes = await dataProvider.getOne("contacts", {
      id: data.contact_id,
    });
    if (!contactRes.data) return;

    await update("contacts", {
      id: contactRes.data.id,
      data: { last_seen: new Date().toISOString() },
      previousData: contactRes.data,
    });

    notify("resources.tasks.added");
  };

  if (!identity) return null;

  return (
    <>
      {display === "icon" ? (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="sm"
                  variant="ghost"
                  className="p-2 cursor-pointer"
                  onClick={() => handleOpen(true)}
                  aria-label={translate("resources.tasks.action.create")}
                />
              }
            >
              <Plus className="w-4 h-4" />
            </TooltipTrigger>
            <TooltipContent>
              {translate("resources.tasks.action.create")}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        <div className="my-2 space-y-2">
          {showNextStepSuggestion && !selectContact && contact ? (
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-primary">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  Siguiente paso sugerido
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {suggestion.stageLabel}
                </span>
              </div>
              <p className="text-xs font-medium text-foreground">
                {suggestion.text}
              </p>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {suggestion.hint}
              </p>
              <div className="pt-0.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 px-2.5 text-xs cursor-pointer"
                  onClick={() => handleOpen(true)}
                >
                  Programar y personalizar
                  <ArrowRight className="h-3 w-3 ml-1" />
                </Button>
              </div>
            </div>
          ) : null}

          <Button
            variant="outline"
            className="h-7 cursor-pointer"
            onClick={() => handleOpen(true)}
            size="sm"
          >
            <Plus className="w-4 h-4" />
            {translate("resources.tasks.action.add")}
          </Button>
        </div>
      )}

      <CreateBase
        resource="tasks"
        record={{
          type: draftTask.type ?? suggestion.defaultType,
          text: draftTask.text ?? suggestion.text,
          contact_id: contact?.id,
          due_date: draftTask.due_date,
          sales_id: identity.id,
        }}
        mutationOptions={{ onSuccess: handleSuccess }}
      >
        <Dialog open={open} onOpenChange={() => setOpen(false)}>
          <DialogContent className="lg:max-w-xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0">
            <Form
              key={`${draftTask.due_date ?? "init"}-${draftTask.text ?? ""}`}
              className="flex flex-col gap-4"
            >
              <DialogHeader>
                <DialogTitle>
                  {!selectContact
                    ? translate("resources.tasks.dialog.create_for", {
                        name: getContactRepresentation(contact!),
                      })
                    : translate("resources.tasks.dialog.create")}
                </DialogTitle>
              </DialogHeader>
              <TaskFormContent
                selectContact={selectContact}
                quickOptions={suggestion.quickOptions}
              />
              <DialogFooter className="w-full justify-end">
                <SaveButton />
              </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      </CreateBase>
    </>
  );
};
