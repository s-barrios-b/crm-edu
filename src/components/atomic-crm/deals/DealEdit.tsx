import { useQueryClient } from "@tanstack/react-query";
import {
  EditBase,
  Form,
  useEditContext,
  useNotify,
  useRecordContext,
  useRedirect,
  useTranslate,
} from "ra-core";
import { Lock } from "lucide-react";
import { Link } from "react-router";
import { DeleteButton } from "@/components/admin/delete-button";
import { ReferenceField } from "@/components/admin/reference-field";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { FormToolbar } from "../layout/FormToolbar";
import { CompanyAvatar } from "../companies/CompanyAvatar";
import { usePeriodContext } from "../root/PeriodContext";
import type { Deal } from "../types";
import { DealInputs } from "./DealInputs";

export const DealEdit = ({ open, id }: { open: boolean; id?: string }) => {
  const redirect = useRedirect();
  const notify = useNotify();
  const queryClient = useQueryClient();

  const handleClose = () => {
    redirect("/deals", undefined, undefined, undefined, {
      _scrollToTop: false,
    });
  };

  return (
    <Dialog open={open} onOpenChange={() => handleClose()}>
      <DialogContent className="lg:max-w-4xl overflow-y-auto smooth-scrollbar max-h-9/10 top-1/20 translate-y-0">
        {id ? (
          <EditBase
            id={id}
            mutationMode="pessimistic"
            mutationOptions={{
              onSuccess: async () => {
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ["deals"] }),
                  queryClient.invalidateQueries({ queryKey: ["contacts"] }),
                  queryClient.invalidateQueries({
                    queryKey: ["contacts_summary"],
                  }),
                  queryClient.invalidateQueries({
                    queryKey: ["contact_notes"],
                  }),
                  queryClient.invalidateQueries({ queryKey: ["deal_notes"] }),
                  queryClient.invalidateQueries({
                    queryKey: ["activity_log"],
                  }),
                ]);
                notify("resources.deals.updated", {});
                redirect(`/deals/${id}/show`, undefined, undefined, undefined, {
                  _scrollToTop: false,
                });
              },
            }}
          >
            <DealEditContent />
          </EditBase>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

function DealEditContent() {
  const { record, isPending } = useEditContext<Deal>();
  const { isDealReadOnly } = usePeriodContext();
  if (isPending || !record) {
    return null;
  }
  if (isDealReadOnly(record)) {
    return (
      <div className="py-8 flex flex-col items-center text-center gap-3">
        <Lock className="h-8 w-8 text-amber-600" />
        <DialogTitle className="text-lg font-semibold">
          Periodo cerrado (Solo lectura)
        </DialogTitle>
        <p className="text-sm text-muted-foreground max-w-md">
          Este proceso pertenece a un periodo cerrado y solo puede ser editado
          por un administrador.
        </p>
        <Link
          to={`/deals/${record.id}/show`}
          className={cn(buttonVariants({ variant: "outline" }), "h-9")}
        >
          Volver al proceso
        </Link>
      </div>
    );
  }
  return (
    <>
      <EditHeader />
      <Form key={record.id}>
        <DealInputs />
        <FormToolbar />
      </Form>
    </>
  );
}

function EditHeader() {
  const translate = useTranslate();
  const { defaultTitle } = useEditContext<Deal>();
  const deal = useRecordContext<Deal>();
  if (!deal) {
    return null;
  }

  return (
    <DialogTitle className="pb-0">
      <div className="flex justify-between items-start">
        <div className="flex items-center gap-4">
          <ReferenceField source="company_id" reference="companies" link="show">
            <CompanyAvatar />
          </ReferenceField>
          <h2 className="text-xl font-semibold">{defaultTitle}</h2>
        </div>
        <div className="flex gap-2 pr-12">
          <DeleteButton />
          <Link
            to={`/deals/${deal.id}/show`}
            className={cn(buttonVariants({ variant: "outline" }), "h-9")}
          >
            {translate("resources.deals.action.back_to_deal")}
          </Link>
        </div>
      </div>
    </DialogTitle>
  );
}
