import { DragDropContext, type OnDragEndResponder } from "@hello-pangea/dnd";
import { useQueryClient } from "@tanstack/react-query";
import isEqual from "lodash/isEqual";
import { useListContext, useNotify } from "ra-core";
import { useEffect, useState } from "react";

import { neonQueuedFetch } from "../providers/neon/requestQueue";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import type { Deal } from "../types";
import { DealColumn } from "./DealColumn";
import type { DealsByStage } from "./stages";
import { getDealsByStage } from "./stages";

export const DealListContent = () => {
  const { dealStages } = useConfigurationContext();
  const { isReadOnlyForUser, isDealReadOnly } = usePeriodContext();
  const { data: unorderedDeals, isPending, refetch } = useListContext<Deal>();
  const queryClient = useQueryClient();
  const notify = useNotify();

  const [dealsByStage, setDealsByStage] = useState<DealsByStage>(
    getDealsByStage([], dealStages),
  );

  useEffect(() => {
    if (unorderedDeals) {
      const newDealsByStage = getDealsByStage(unorderedDeals, dealStages);
      if (!isEqual(newDealsByStage, dealsByStage)) {
        setDealsByStage(newDealsByStage);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unorderedDeals]);

  if (isPending) return null;

  const onDragEnd: OnDragEndResponder = (result) => {
    const { destination, source } = result;

    if (!destination) {
      return;
    }

    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    const sourceStage = source.droppableId;
    const destinationStage = destination.droppableId;
    const sourceDeal = dealsByStage[sourceStage][source.index]!;
    if (isReadOnlyForUser || isDealReadOnly(sourceDeal)) {
      notify("Periodo cerrado: modo solo lectura para gestores.", {
        type: "warning",
      });
      return;
    }
    const previousDealsByStage = dealsByStage;

    // compute local state change synchronously (immutably)
    setDealsByStage(
      updateDealStageLocal(
        sourceDeal,
        { stage: sourceStage, index: source.index },
        { stage: destinationStage, index: destination.index },
        dealsByStage,
      ),
    );

    // persist atomically via RPC endpoint; revert local UI if request fails
    reorderDealOnServer(sourceDeal.id, destinationStage, destination.index)
      .then(async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["contacts"] }),
          queryClient.invalidateQueries({ queryKey: ["contacts_summary"] }),
          queryClient.invalidateQueries({ queryKey: ["contact_notes"] }),
          queryClient.invalidateQueries({ queryKey: ["activity_log"] }),
        ]);
        refetch();
      })
      .catch((err) => {
        setDealsByStage(previousDealsByStage);
        notify(
          err instanceof Error
            ? err.message
            : "No se pudo mover el proceso. Se restauró la posición anterior.",
          { type: "error" },
        );
      });
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {dealStages.map((stage) => (
          <DealColumn
            stage={stage.value}
            deals={dealsByStage[stage.value]}
            readOnly={isReadOnlyForUser}
            key={stage.value}
          />
        ))}
      </div>
    </DragDropContext>
  );
};

const updateDealStageLocal = (
  sourceDeal: Deal,
  source: { stage: string; index: number },
  destination: {
    stage: string;
    index?: number; // undefined if dropped after the last item
  },
  dealsByStage: DealsByStage,
): DealsByStage => {
  if (source.stage === destination.stage) {
    // moving deal inside the same column without mutating state
    const column = [...(dealsByStage[source.stage] ?? [])];
    column.splice(source.index, 1);
    column.splice(destination.index ?? column.length, 0, sourceDeal);
    return {
      ...dealsByStage,
      [destination.stage]: column,
    };
  }
  // moving deal across columns without mutating state
  const sourceColumn = [...(dealsByStage[source.stage] ?? [])];
  const destinationColumn = [...(dealsByStage[destination.stage] ?? [])];
  sourceColumn.splice(source.index, 1);
  destinationColumn.splice(destination.index ?? destinationColumn.length, 0, {
    ...sourceDeal,
    stage: destination.stage,
  });
  return {
    ...dealsByStage,
    [source.stage]: sourceColumn,
    [destination.stage]: destinationColumn,
  };
};

const reorderDealOnServer = async (
  dealId: number | string,
  destinationStage: string,
  destinationIndex: number,
) => {
  const res = await neonQueuedFetch("/api/rpc/reorder-deals", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dealId,
      destinationStage,
      destinationIndex,
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message || "No se pudo reordenar el proceso.");
  }
};
