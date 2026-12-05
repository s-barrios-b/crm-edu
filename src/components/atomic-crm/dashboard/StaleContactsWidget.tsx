import { differenceInDays } from "date-fns";
import { AlertTriangle } from "lucide-react";
import { useGetIdentity, useGetList } from "ra-core";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { Avatar } from "../contacts/Avatar";
import { SimpleList } from "../simple-list/SimpleList";
import type { Contact } from "../types";

const SLA_DAY_OPTIONS = [3, 5, 7, 14] as const;

export const StaleContactsWidget = () => {
  const { identity } = useGetIdentity();
  const [thresholdDays, setThresholdDays] = useState<number>(5);
  const [onlyMine, setOnlyMine] = useState<boolean>(true);

  const cutoffIso = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - thresholdDays);
    return cutoff.toISOString();
  }, [thresholdDays]);

  const filter = useMemo(() => {
    const base: Record<string, unknown> = {
      "last_seen@lte": cutoffIso,
    };
    if (onlyMine && Number.isInteger(identity?.id)) {
      base.sales_id = identity?.id;
    }
    return base;
  }, [cutoffIso, onlyMine, identity?.id]);

  const {
    data: staleContacts,
    total: staleTotal,
    isPending,
  } = useGetList<Contact>(
    "contacts",
    {
      pagination: { page: 1, perPage: 8 },
      sort: { field: "last_seen", order: "ASC" },
      filter,
    },
    { enabled: !onlyMine || Number.isInteger(identity?.id) },
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="text-amber-600 w-5 h-5 shrink-0" />
          <h2 className="text-lg font-semibold text-muted-foreground truncate">
            Sin seguimiento (&gt;{thresholdDays}d)
          </h2>
        </div>
        {staleTotal ? (
          <Badge variant="destructive" className="shrink-0">
            {staleTotal}
          </Badge>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1">
          {SLA_DAY_OPTIONS.map((days) => (
            <Button
              key={days}
              type="button"
              size="xs"
              variant={thresholdDays === days ? "default" : "outline"}
              className="h-6 px-2 text-xs cursor-pointer"
              onClick={() => setThresholdDays(days)}
            >
              {days}d
            </Button>
          ))}
        </div>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="h-6 px-2 text-xs cursor-pointer"
          onClick={() => setOnlyMine((prev) => !prev)}
        >
          {onlyMine ? "Solo míos" : "Todos"}
        </Button>
      </div>

      <Card className="py-0">
        <SimpleList<Contact>
          linkType="show"
          data={staleContacts}
          total={staleTotal}
          isPending={isPending}
          resource="contacts"
          className="[&>li:first-child>a]:rounded-t-xl [&>li:last-child>a]:rounded-b-xl"
          primaryText={(contact) =>
            `${contact.first_name} ${contact.last_name}`
          }
          secondaryText={(contact) => {
            const days = contact.last_seen
              ? differenceInDays(new Date(), new Date(contact.last_seen))
              : thresholdDays;
            return (
              <span className="text-amber-700 dark:text-amber-400">
                Hace {days} días sin actividad
              </span>
            );
          }}
          leftAvatar={(contact) => <Avatar record={contact} />}
          empty={
            <div className="p-4 text-sm text-muted-foreground">
              Al día: no hay contactos sin seguimiento por más de{" "}
              {thresholdDays} días.
            </div>
          }
        />
      </Card>
    </div>
  );
};
