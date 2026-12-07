import { AlertTriangle, ExternalLink, Lock } from "lucide-react";
import {
  CreateBase,
  Form,
  useCreate,
  useGetIdentity,
  useNotify,
  useRedirect,
  type MutationMode,
} from "ra-core";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

import { ContactInputs } from "./ContactInputs";
import { FormToolbar } from "../layout/FormToolbar";
import { usePeriodContext } from "../root/PeriodContext";
import {
  cleanupContactForCreate,
  defaultEmailJsonb,
  defaultPhoneJsonb,
} from "./contactModel";

interface DuplicateContactInfo {
  id: number;
  first_name?: string | null;
  last_name?: string | null;
}

export const ContactCreate = ({
  mutationMode,
}: {
  mutationMode?: MutationMode;
}) => {
  const { identity } = useGetIdentity();
  const { isReadOnlyForUser } = usePeriodContext();
  const notify = useNotify();
  const redirect = useRedirect();
  const [create, { isPending: isForcing }] = useCreate();
  const [duplicate, setDuplicate] = useState<DuplicateContactInfo | null>(null);
  const lastPayloadRef = useRef<Record<string, unknown> | null>(null);

  if (isReadOnlyForUser) {
    return (
      <div className="max-w-xl mx-auto mt-8">
        <Card>
          <CardContent className="py-8 flex flex-col items-center text-center gap-3">
            <Lock className="h-8 w-8 text-amber-600" />
            <h2 className="text-lg font-semibold">
              Periodo cerrado (Solo lectura)
            </h2>
            <p className="text-sm text-muted-foreground">
              No puedes crear contactos en un periodo cerrado. Selecciona un
              periodo abierto o contacta a un administrador.
            </p>
            <Button variant="outline" render={<Link to="/contacts" />}>
              Volver a contactos
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleForceCreate = () => {
    if (!lastPayloadRef.current) return;
    create(
      "contacts",
      {
        data: {
          ...lastPayloadRef.current,
          __force: true,
        },
      },
      {
        onSuccess: (created) => {
          setDuplicate(null);
          notify("Contacto creado correctamente.", { type: "success" });
          redirect("show", "contacts", created.id);
        },
        onError: (err: any) => {
          notify(err?.message || "No se pudo crear el contacto.", {
            type: "error",
          });
        },
      },
    );
  };

  return (
    <CreateBase
      redirect="show"
      transform={(data) => {
        const cleaned = cleanupContactForCreate(data);
        lastPayloadRef.current = cleaned as Record<string, unknown>;
        return cleaned;
      }}
      mutationMode={mutationMode}
      mutationOptions={{
        onError: (error: any) => {
          const dup = error?.body?.duplicate as
            DuplicateContactInfo | undefined;
          if (error?.status === 409 && dup?.id) {
            setDuplicate(dup);
            notify(
              error?.body?.message ||
                "Ya existe un contacto con este correo o teléfono.",
              { type: "warning" },
            );
            return;
          }
          notify(error?.message || "Error al crear el contacto.", {
            type: "error",
          });
        },
      }}
    >
      <div className="mt-2 flex lg:mr-72">
        <div className="flex-1 space-y-4">
          {duplicate ? (
            <Alert className="border-amber-500/60 bg-amber-50 dark:bg-amber-950/30">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertTitle>Posible contacto duplicado detectado</AlertTitle>
              <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span>
                  Ya existe{" "}
                  <strong>
                    {[duplicate.first_name, duplicate.last_name]
                      .filter(Boolean)
                      .join(" ") || `Contacto #${duplicate.id}`}
                  </strong>{" "}
                  con ese correo electrónico o teléfono.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    render={
                      <Link
                        to={`/contacts/${duplicate.id}/show`}
                        className="flex items-center gap-1.5"
                      />
                    }
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Ver existente
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={isForcing}
                    onClick={handleForceCreate}
                  >
                    Crear de todos modos
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : null}

          <Form
            defaultValues={{
              sales_id: identity?.id,
              email_jsonb: defaultEmailJsonb,
              phone_jsonb: defaultPhoneJsonb,
            }}
          >
            <Card>
              <CardContent>
                <ContactInputs />
                <FormToolbar />
              </CardContent>
            </Card>
          </Form>
        </div>
      </div>
    </CreateBase>
  );
};
