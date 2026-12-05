import {
  email,
  minLength,
  required,
  useGetIdentity,
  useRecordContext,
} from "ra-core";
import { BooleanInput } from "@/components/admin/boolean-input";
import { TextInput } from "@/components/admin/text-input";

import type { Sale } from "../types";

export function SalesInputs() {
  const { identity } = useGetIdentity();
  const record = useRecordContext<Sale>();
  const isCreate = !record?.id;

  return (
    <div className="space-y-4 w-full">
      <TextInput source="first_name" validate={required()} helperText={false} />
      <TextInput source="last_name" validate={required()} helperText={false} />
      <TextInput
        source="email"
        validate={[required(), email()]}
        helperText={false}
      />
      <TextInput
        source="password"
        type="password"
        label={
          isCreate
            ? "Contraseña inicial (mín. 6 caracteres)"
            : "Nueva contraseña (opcional)"
        }
        validate={isCreate ? [required(), minLength(6)] : [minLength(6)]}
        helperText={
          isCreate
            ? "El gestor podrá iniciar sesión inmediatamente con este correo y contraseña."
            : "Déjalo vacío para mantener la contraseña actual."
        }
      />
      <BooleanInput
        source="administrator"
        readOnly={record?.id === identity?.id}
        helperText={false}
      />
      <BooleanInput
        source="disabled"
        readOnly={record?.id === identity?.id}
        helperText={false}
      />
    </div>
  );
}
