import { Draggable } from "@hello-pangea/dnd";
import { useRedirect, RecordContextProvider } from "ra-core";
import { ReferenceField } from "@/components/admin/reference-field";
import { Card, CardContent } from "@/components/ui/card";

import { CompanyAvatar } from "../companies/CompanyAvatar";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import type { Deal } from "../types";
import { formatDealCategories } from "./dealUtils";

export const DealCard = ({
  deal,
  index,
  readOnly = false,
}: {
  deal: Deal;
  index: number;
  readOnly?: boolean;
}) => {
  const { isDealReadOnly } = usePeriodContext();
  if (!deal) return null;
  const dragDisabled = readOnly || isDealReadOnly(deal);

  return (
    <Draggable
      draggableId={String(deal.id)}
      index={index}
      isDragDisabled={dragDisabled}
    >
      {(provided, snapshot) => (
        <DealCardContent provided={provided} snapshot={snapshot} deal={deal} />
      )}
    </Draggable>
  );
};

export const DealCardContent = ({
  provided,
  snapshot,
  deal,
}: {
  provided?: any;
  snapshot?: any;
  deal: Deal;
}) => {
  const { dealCategories } = useConfigurationContext();
  const redirect = useRedirect();
  const handleClick = () => {
    redirect(`/deals/${deal.id}/show`, undefined, undefined, undefined, {
      _scrollToTop: false,
    });
  };
  const categoriesLabel = formatDealCategories(dealCategories, deal.categories);
  const programaLabel = String(
    deal.custom_values?.programa_negocio || "",
  ).trim();
  const cohorte = String(
    deal.period || deal.custom_values?.cohorte_negocio || "",
  ).trim();
  const subtitle = [programaLabel || categoriesLabel, cohorte]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="cursor-pointer"
      {...provided?.draggableProps}
      {...provided?.dragHandleProps}
      ref={provided?.innerRef}
      onClick={handleClick}
    >
      <RecordContextProvider value={deal}>
        <Card
          className={`py-3 transition-shadow duration-150 ease-out motion-reduce:transition-none ${
            snapshot?.isDragging
              ? "opacity-90 shadow-lg"
              : "shadow-sm hover:shadow-md"
          }`}
        >
          <CardContent className="px-3 flex flex-col min-w-0">
            <div className="flex-1 flex items-start gap-2 min-w-0">
              <p
                className="flex-1 min-w-0 line-clamp-2 text-sm font-medium mb-2"
                title={deal.name}
              >
                <ReferenceField
                  source="company_id"
                  reference="companies"
                  link={false}
                />
                {deal.company_id != null && " - "}
                {deal.name}
              </p>
              <div className="shrink-0">
                <ReferenceField
                  source="company_id"
                  reference="companies"
                  link={false}
                >
                  <CompanyAvatar width={20} height={20} />
                </ReferenceField>
              </div>
            </div>
            {subtitle ? (
              <p
                className="text-xs text-muted-foreground truncate"
                title={subtitle}
              >
                {subtitle}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </RecordContextProvider>
    </div>
  );
};
