import { ShowBase, type Identifier } from "ra-core";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ContactDetailView } from "./ContactDetailView";

interface ContactPeekDialogProps {
  contactId: Identifier | null;
  onClose: () => void;
}

export const ContactPeekDialog = ({
  contactId,
  onClose,
}: ContactPeekDialogProps) => {
  return (
    <Dialog
      open={contactId != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        initialFocus={false}
        className="sm:max-w-4xl w-[94vw] h-[86vh] max-h-[86vh] p-0 gap-0 overflow-hidden flex flex-col rounded-2xl shadow-2xl"
      >
        {contactId != null ? (
          <ShowBase resource="contacts" id={contactId}>
            <ContactDetailView mode="peek" onClose={onClose} />
          </ShowBase>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
