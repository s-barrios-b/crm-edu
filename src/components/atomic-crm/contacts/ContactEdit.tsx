import { Lock } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EditBase, Form, useEditContext, type MutationMode } from "ra-core";

import { usePeriodContext } from "../root/PeriodContext";
import type { Contact } from "../types";
import { ContactAside } from "./ContactAside";
import { ContactInputs } from "./ContactInputs";
import { FormToolbar } from "../layout/FormToolbar";
import {
  cleanupContactForEdit,
  defaultEmailJsonb,
  defaultPhoneJsonb,
} from "./contactModel";

export const ContactEdit = ({
  mutationMode,
}: {
  mutationMode?: MutationMode;
}) => (
  <EditBase
    redirect="show"
    transform={cleanupContactForEdit}
    mutationMode={mutationMode}
  >
    <ContactEditContent />
  </EditBase>
);

const normalizeContactArrayFields = (record: Contact) => ({
  ...record,
  email_jsonb:
    record.email_jsonb && record.email_jsonb.length > 0
      ? record.email_jsonb
      : defaultEmailJsonb,
  phone_jsonb:
    record.phone_jsonb && record.phone_jsonb.length > 0
      ? record.phone_jsonb
      : defaultPhoneJsonb,
});

const ContactEditContent = () => {
  const { isPending, record } = useEditContext<Contact>();
  const { isContactReadOnly } = usePeriodContext();
  if (isPending || !record) return null;

  if (isContactReadOnly(record)) {
    return (
      <div className="max-w-xl mx-auto mt-8">
        <Card>
          <CardContent className="py-8 flex flex-col items-center text-center gap-3">
            <Lock className="h-8 w-8 text-amber-600" />
            <h2 className="text-lg font-semibold">
              Periodo cerrado (Solo lectura)
            </h2>
            <p className="text-sm text-muted-foreground">
              Este contacto pertenece a un periodo cerrado y solo puede ser
              modificado por un administrador.
            </p>
            <Button
              variant="outline"
              render={<Link to={`/contacts/${record.id}/show`} />}
            >
              Volver a la ficha del contacto
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mt-2 flex gap-8">
      <Form
        className="flex flex-1 flex-col gap-4"
        record={normalizeContactArrayFields(record)}
      >
        <Card>
          <CardContent>
            <ContactInputs />
            <FormToolbar />
          </CardContent>
        </Card>
      </Form>

      <ContactAside link="show" />
    </div>
  );
};
