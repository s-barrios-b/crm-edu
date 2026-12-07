import { AutocompleteInput } from "@/components/admin/autocomplete-input";
import { ReferenceInput } from "@/components/admin/reference-input";
import { SelectInput } from "@/components/admin/select-input";
import { TextInput } from "@/components/admin/text-input";
import { required } from "ra-core";
import { useFormContext } from "react-hook-form";
import { Sparkles } from "lucide-react";
import { DateTimeInput } from "@/components/admin";

import { contactOptionText } from "../misc/ContactOption";
import { useConfigurationContext } from "../root/ConfigurationContext";

export const TaskFormContent = ({
  selectContact,
  quickOptions,
}: {
  selectContact?: boolean;
  quickOptions?: string[];
}) => {
  const { taskTypes } = useConfigurationContext();
  const form = useFormContext();
  const currentText = form?.watch?.("text") as string | undefined;

  return (
    <div className="flex flex-col gap-4">
      {quickOptions && quickOptions.length > 0 && form?.setValue ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <span>Sugerencias de siguiente paso (personalizable)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {quickOptions.map((option) => {
              const isSelected = currentText?.trim() === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() =>
                    form.setValue("text", option, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                  className={`rounded-md border px-2 py-1 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "border-primary bg-primary/10 text-primary font-medium"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <TextInput
        // focused by FormDrawer once open: autoFocus would fire while the drawer
        // still slides in, and iOS would scroll the form out of view
        data-autofocus
        source="text"
        validate={required()}
        multiline
        className="m-0"
        helperText={false}
      />
      {selectContact && (
        <ReferenceInput source="contact_id" reference="contacts_summary">
          <AutocompleteInput
            label="resources.tasks.fields.contact_id"
            optionText={contactOptionText}
            helperText={false}
            validate={required()}
            modal
          />
        </ReferenceInput>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <DateTimeInput
          source="due_date"
          helperText={false}
          validate={required()}
        />
        <SelectInput
          source="type"
          validate={required()}
          choices={taskTypes}
          optionText="label"
          optionValue="value"
          defaultValue="call"
          helperText={false}
        />
      </div>
    </div>
  );
};
