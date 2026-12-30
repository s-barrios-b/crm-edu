import { ResponsiveBar } from "@nivo/bar";
import { format, startOfMonth } from "date-fns";
import { TrendingUp } from "lucide-react";
import { useGetList, useTranslate } from "ra-core";
import { memo, useMemo } from "react";

import { findDealLabel } from "../deals/dealUtils";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import type { Deal } from "../types";

const LOST_STAGES = new Set(["perdido", "lost"]);

const sixMonthsAgo = new Date(
  new Date().setMonth(new Date().getMonth() - 6),
).toISOString();

export const DealsChart = memo(() => {
  const translate = useTranslate();
  const { dealStages, dealPipelineStatuses } = useConfigurationContext();
  const { selectedPeriod } = usePeriodContext();
  const wonStageValue = dealPipelineStatuses[0] ?? "matriculado";
  const wonLabel =
    findDealLabel(dealStages, wonStageValue) ??
    findDealLabel(dealStages, "won") ??
    "Matriculado";
  const lostLabel =
    findDealLabel(dealStages, "perdido") ??
    findDealLabel(dealStages, "lost") ??
    "Perdido";

  const isWonStage = (stage: string) =>
    dealPipelineStatuses.includes(stage) ||
    stage === "matriculado" ||
    stage === "won";
  const isLostStage = (stage: string) => LOST_STAGES.has(stage);

  const dealFilter = useMemo(
    () => ({
      "created_at@gte": sixMonthsAgo,
      ...(selectedPeriod && selectedPeriod !== "all"
        ? { period: selectedPeriod }
        : {}),
    }),
    [selectedPeriod],
  );

  const { data, isPending } = useGetList<Deal>("deals", {
    pagination: { perPage: 200, page: 1 },
    sort: {
      field: "created_at",
      order: "ASC",
    },
    filter: dealFilter,
  });

  const months = useMemo(() => {
    if (!data) return [];
    const dealsByMonth = data.reduce(
      (acc, deal) => {
        const month = startOfMonth(deal.created_at ?? new Date()).toISOString();
        if (!acc[month]) {
          acc[month] = [];
        }
        acc[month].push(deal);
        return acc;
      },
      {} as Record<string, Deal[]>,
    );

    return Object.keys(dealsByMonth).map((month) => ({
      date: format(month, "MMM"),
      Matriculados: dealsByMonth[month].filter((deal) => isWonStage(deal.stage))
        .length,
      "En proceso": dealsByMonth[month].filter(
        (deal) => !isWonStage(deal.stage) && !isLostStage(deal.stage),
      ).length,
      Perdidos: -dealsByMonth[month].filter((deal) => isLostStage(deal.stage))
        .length,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, dealPipelineStatuses]);

  if (isPending) return null;

  const range = months.reduce(
    (acc, month) => {
      acc.min = Math.min(acc.min, month.Perdidos);
      acc.max = Math.max(acc.max, month.Matriculados + month["En proceso"]);
      return acc;
    },
    { min: 0, max: 1 },
  );

  return (
    <div className="flex flex-col">
      <div className="flex items-center mb-4">
        <div className="mr-3 flex">
          <TrendingUp className="text-muted-foreground w-6 h-6" />
        </div>
        <h2 className="text-xl font-semibold text-muted-foreground">
          {translate("crm.dashboard.deals_chart")}
        </h2>
      </div>
      <div className="h-[340px]">
        <ResponsiveBar
          data={months}
          indexBy="date"
          keys={["Matriculados", "En proceso", "Perdidos"]}
          colors={["#078930", "#C9A227", "#A3161A"]}
          margin={{ top: 30, right: 40, bottom: 30, left: 0 }}
          padding={0.3}
          valueScale={{
            type: "linear",
            min: range.min === 0 ? 0 : range.min - 1,
            max: Math.max(2, range.max + 1),
          }}
          indexScale={{ type: "band", round: true }}
          enableGridX={true}
          enableGridY={false}
          enableLabel={false}
          tooltip={({ id, value, indexValue }) => (
            <div className="p-2 bg-secondary rounded shadow inline-flex items-center gap-1 text-secondary-foreground text-xs">
              <strong>
                {indexValue} · {String(id)}:
              </strong>
              <span>{Math.abs(Number(value))} proceso(s)</span>
            </div>
          )}
          axisTop={{
            tickSize: 0,
            tickPadding: 12,
            style: {
              ticks: {
                text: {
                  fill: "var(--color-muted-foreground)",
                },
              },
            },
          }}
          axisBottom={{
            legendPosition: "middle",
            legendOffset: 50,
            tickSize: 0,
            tickPadding: 12,
            style: {
              ticks: {
                text: {
                  fill: "var(--color-muted-foreground)",
                },
              },
            },
          }}
          axisLeft={null}
          axisRight={{
            format: (v: number) => `${Math.abs(v)}`,
            tickValues: 5,
            style: {
              ticks: {
                text: {
                  fill: "var(--color-muted-foreground)",
                },
              },
            },
          }}
          markers={
            [
              {
                axis: "y",
                value: 0,
                lineStyle: { strokeOpacity: 0 },
                textStyle: { fill: "#078930" },
                legend: wonLabel,
                legendPosition: "top-left",
                legendOrientation: "vertical",
              },
              {
                axis: "y",
                value: 0,
                lineStyle: {
                  stroke: "#A3161A",
                  strokeWidth: 1,
                },
                textStyle: { fill: "#A3161A" },
                legend: lostLabel,
                legendPosition: "bottom-left",
                legendOrientation: "vertical",
              },
            ] as any
          }
        />
      </div>
    </div>
  );
});
