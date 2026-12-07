import { required, useTranslate } from "ra-core";
import { AutocompleteArrayInput } from "@/components/admin/autocomplete-array-input";
import { ReferenceArrayInput } from "@/components/admin/reference-array-input";
import { ReferenceInput } from "@/components/admin/reference-input";
import { TextInput } from "@/components/admin/text-input";
import { DateInput } from "@/components/admin/date-input";
import { SelectInput } from "@/components/admin/select-input";
import { Separator } from "@/components/ui/separator";
import { useIsMobile } from "@/hooks/use-mobile";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import { AutocompleteCompanyInput } from "../companies/AutocompleteCompanyInput.tsx";
import { CustomFieldsInputs } from "../misc/CustomFieldsInputs";
import { AutocompleteContactInput } from "../contacts/AutocompleteContactInput.tsx";
import { validateClosingDate } from "./dealUtils";

export const DealInputs = () => {
  const isMobile = useIsMobile();
  return (
    <div className="flex flex-col gap-10 p-1">
      <DealInfoInputs />

      <div className={`flex gap-6 ${isMobile ? "flex-col" : "flex-row"}`}>
        <DealLinkedToInputs />
        <Separator orientation={isMobile ? "horizontal" : "vertical"} />
        <DealMiscInputs />
      </div>
    </div>
  );
};

const DealInfoInputs = () => {
  return (
    <div className="flex flex-col gap-4 flex-1">
      <TextInput source="name" validate={required()} helperText={false} />
      <TextInput source="description" multiline rows={3} helperText={false} />
    </div>
  );
};

const DealLinkedToInputs = () => {
  const translate = useTranslate();
  return (
    <div className="flex flex-col gap-4 flex-1">
      <h6 className="text-lg font-semibold">
        {translate("resources.deals.inputs.linked_to")}
      </h6>
      <ReferenceInput source="company_id" reference="companies">
        <AutocompleteCompanyInput
          label="resources.deals.fields.company_id"
          validate={required()}
          modal
        />
      </ReferenceInput>

      <ReferenceArrayInput source="contact_ids" reference="contacts_summary">
        <AutocompleteContactInput label="resources.deals.fields.contact_ids" />
      </ReferenceArrayInput>
    </div>
  );
};

const DealMiscInputs = () => {
  const {
    dealStages,
    dealCategories,
    periods: fallbackPeriods,
    activePeriod,
  } = useConfigurationContext();
  const { periods, openPeriods, selectedPeriod, isAdmin } = usePeriodContext();
  const translate = useTranslate();
  const selectablePeriods = isAdmin ? periods : openPeriods;
  const periodChoices =
    selectablePeriods.length > 0
      ? selectablePeriods.map((p) => ({ value: p.code, label: p.code }))
      : (fallbackPeriods ?? ["2026-2", "2027-1"]).map((p) => ({
          value: p,
          label: p,
        }));
  const defaultPeriodValue =
    selectedPeriod &&
    selectedPeriod !== "all" &&
    periodChoices.some((c) => c.value === selectedPeriod)
      ? selectedPeriod
      : (periodChoices[0]?.value ?? activePeriod ?? "2026-2");
  return (
    <div className="flex flex-col gap-4 flex-1">
      <h6 className="text-lg font-semibold">
        {translate("resources.deals.field_categories.misc")}
      </h6>

      <SelectInput
        source="period"
        label="Periodo / Cohorte"
        choices={periodChoices}
        optionText="label"
        optionValue="value"
        defaultValue={defaultPeriodValue}
        helperText={false}
        validate={required()}
      />
      <AutocompleteArrayInput
        source="categories"
        choices={dealCategories}
        optionText="label"
        optionValue="value"
        helperText={false}
      />
      <DateInput
        validate={validateClosingDate}
        source="expected_closing_date"
        helperText={false}
      />
      <SelectInput
        source="stage"
        choices={dealStages}
        optionText="label"
        optionValue="value"
        defaultValue={dealStages[0]?.value ?? "interesado"}
        helperText={false}
        validate={required()}
      />
      <CustomFieldsInputs entityType="deal" />
    </div>
  );
};
