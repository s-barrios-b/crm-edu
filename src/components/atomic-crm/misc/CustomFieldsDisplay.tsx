import { Badge } from "@/components/ui/badge";
import { useCustomFields } from "./CustomFieldsInputs";

export const CustomFieldsDisplay = ({
  entityType,
  values,
}: {
  entityType: "contact" | "deal";
  values?: Record<string, string | number | boolean | null> | null;
}) => {
  const { data: fields } = useCustomFields(entityType);

  if (!fields || fields.length === 0 || !values) return null;

  const populated = fields.filter((f) => {
    const v = values[f.key];
    return v !== undefined && v !== null && String(v).trim() !== "";
  });

  if (populated.length === 0) return null;

  return (
    <div className="my-3 flex flex-wrap gap-2">
      {populated.map((field) => {
        const raw = values[field.key];
        const formatted =
          typeof raw === "boolean" ? (raw ? "Sí" : "No") : String(raw);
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
  );
};
