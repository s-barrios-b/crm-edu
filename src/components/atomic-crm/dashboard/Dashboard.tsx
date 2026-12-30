import { useGetList } from "ra-core";

import { config } from "../root/config";
import { usePeriodContext } from "../root/PeriodContext";
import type { Contact } from "../types";
import { DashboardActivityLog } from "./DashboardActivityLog";
import { DashboardStepper } from "./DashboardStepper";
import { DealsChart } from "./DealsChart";
import { HotContacts } from "./HotContacts";
import { StaleContactsWidget } from "./StaleContactsWidget";
import { TasksList } from "./TasksList";
import { Welcome } from "./Welcome";

export const Dashboard = () => {
  const { selectedPeriod } = usePeriodContext();
  const { total: totalContact, isPending: isPendingContact } =
    useGetList<Contact>("contacts", {
      pagination: { page: 1, perPage: 1 },
    });

  const { total: totalDeal, isPending: isPendingDeal } = useGetList<Contact>(
    "deals",
    {
      pagination: { page: 1, perPage: 1 },
      filter:
        selectedPeriod && selectedPeriod !== "all"
          ? { period: selectedPeriod }
          : {},
    },
  );

  const isPending = isPendingContact || isPendingDeal;

  if (isPending) {
    return null;
  }

  if (!totalContact) {
    return <DashboardStepper step={1} />;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 mt-1">
      <div className="md:col-span-3 min-w-0">
        <div className="flex flex-col gap-4 min-w-0">
          {config.isDemo ? <Welcome /> : null}
          <StaleContactsWidget />
          <HotContacts />
        </div>
      </div>
      <div className="md:col-span-6 min-w-0">
        <div className="flex flex-col gap-6 min-w-0">
          {totalDeal ? <DealsChart /> : null}
          <DashboardActivityLog />
        </div>
      </div>

      <div className="md:col-span-3 min-w-0">
        <TasksList />
      </div>
    </div>
  );
};
