import { useState } from "react";
import { useRecordContext } from "ra-core";
import { Calendar, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Contact } from "../types";
import { ContactCalBookingDialog } from "./ContactCalBookingDialog";
import { ContactEmailDialog } from "./ContactEmailDialog";

export const ContactIntegrationsActions = () => {
  const record = useRecordContext<Contact>();
  const [calOpen, setCalOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  if (!record) return null;

  const defaultEmail = record.email_jsonb?.[0]?.email || "";
  const defaultName =
    [record.first_name, record.last_name].filter(Boolean).join(" ").trim() ||
    "Contacto";

  return (
    <>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={() => setCalOpen(true)}
        >
          <Calendar className="w-4 h-4 mr-1.5" />
          Agendar reunión (Cal.com)
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={() => setEmailOpen(true)}
        >
          <Mail className="w-4 h-4 mr-1.5" />
          Enviar correo
        </Button>
      </div>

      <ContactCalBookingDialog
        open={calOpen}
        onOpenChange={setCalOpen}
        contactId={record.id}
        defaultName={defaultName}
        defaultEmail={defaultEmail}
      />

      <ContactEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        contactId={record.id}
        defaultEmail={defaultEmail}
        contact={record}
      />
    </>
  );
};
