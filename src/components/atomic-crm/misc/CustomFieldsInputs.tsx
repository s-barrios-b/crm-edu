/* eslint-disable react-refresh/only-export-components */
import { useQuery } from "@tanstack/react-query";
import { BooleanInput } from "@/components/admin/boolean-input";
import { DateInput } from "@/components/admin/date-input";
import { NumberInput } from "@/components/admin/number-input";
import { SelectInput } from "@/components/admin/select-input";
import { TextInput } from "@/components/admin/text-input";

export interface CustomFieldDefinition {
  id: number;
  key: string;
  label: string;
  entity_type: "contact" | "deal";
  field_type: "text" | "number" | "select" | "boolean" | "date";
  options_json: string[];
  is_base: boolean;
  is_metric: boolean;
  active: boolean;
}

export function useCustomFields(entityType: "contact" | "deal") {
  return useQuery({
    queryKey: ["custom-fields", entityType],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/custom-fields?entityType=${entityType}`, {
        credentials: "include",
      });
      if (!res.ok) return [] as CustomFieldDefinition[];
      const body = (await res.json()) as { data?: CustomFieldDefinition[] };
      return body.data ?? [];
    },
  });
}

export const CustomFieldsInputs = ({
  entityType,
}: {
  entityType: "contact" | "deal";
}) => {
  const { data: fields } = useCustomFields(entityType);

  if (!fields || fields.length === 0) return null;

  return (
    <div className="flex flex-col gap-4 mt-4 pt-4 border-t">
      <h6 className="text-base font-semibold">
        Variables de posgrado y métricas
      </h6>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map((field) => {
          const source = `custom_values.${field.key}`;
          if (field.field_type === "select") {
            const choices = (field.options_json ?? []).map((opt) => ({
              id: opt,
              name: opt,
            }));
            return (
              <SelectInput
                key={field.key}
                source={source}
                label={field.label}
                choices={choices}
                helperText={false}
              />
            );
          }
          if (field.field_type === "number") {
            return (
              <NumberInput
                key={field.key}
                source={source}
                label={field.label}
                helperText={false}
              />
            );
          }
          if (field.field_type === "boolean") {
            return (
              <BooleanInput
                key={field.key}
                source={source}
                label={field.label}
                helperText={false}
              />
            );
          }
          if (field.field_type === "date") {
            return (
              <DateInput
                key={field.key}
                source={source}
                label={field.label}
                helperText={false}
              />
            );
          }
          return (
            <TextInput
              key={field.key}
              source={source}
              label={field.label}
              helperText={false}
            />
          );
        })}
      </div>
    </div>
  );
};
