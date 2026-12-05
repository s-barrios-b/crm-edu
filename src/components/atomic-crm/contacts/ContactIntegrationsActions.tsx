import { useState } from "react";
import { useRecordContext } from "ra-core";
import { Calendar, Mail, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Contact } from "../types";
import { ContactCalBookingDialog } from "./ContactCalBookingDialog";
import { ContactEmailDialog } from "./ContactEmailDialog";
import { ContactWhatsAppDialog } from "./ContactWhatsAppDialog";

export const ContactIntegrationsActions = () => {
  const record = useRecordContext<Contact>();
  const [calOpen, setCalOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);

  if (!record) return null;

  const defaultEmail = record.email_jsonb?.[0]?.email || "";
  const defaultPhone = record.phone_jsonb?.[0]?.number || "";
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          onClick={() => setWaOpen(true)}
        >
          <MessageCircle className="w-4 h-4 mr-1.5" />
          WhatsApp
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

      <ContactWhatsAppDialog
        open={waOpen}
        onOpenChange={setWaOpen}
        contactId={record.id}
        defaultPhone={defaultPhone}
        contact={record}
      />
    </>
  );
};
