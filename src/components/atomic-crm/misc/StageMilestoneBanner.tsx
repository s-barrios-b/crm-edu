import { ArrowRight, Flag, Sparkles } from "lucide-react";
import {
  getStageBadgeClassName,
  type StageMilestone,
} from "./stageMilestoneUtils";

export const StageMilestoneBanner = ({
  milestone,
  compact = false,
}: {
  milestone: StageMilestone;
  compact?: boolean;
}) => {
  const isWon = milestone.toLabel.toLowerCase().includes("matriculado");
  const isLost = milestone.toLabel.toLowerCase().includes("perdido");

  const containerTone = isWon
    ? "border-emerald-500/40 border-l-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30"
    : isLost
      ? "border-rose-400/40 border-l-rose-500 bg-rose-50/60 dark:bg-rose-950/25"
      : "border-primary/25 border-l-primary bg-primary/[0.04] dark:bg-primary/10";

  return (
    <div
      className={`rounded-lg border border-l-4 ${containerTone} ${
        compact ? "px-3 py-2" : "px-3.5 py-2.5"
      } space-y-1.5`}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {milestone.kind === "new_deal" ? (
          <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
        ) : (
          <Flag className="h-3.5 w-3.5 text-primary shrink-0" />
        )}
        <span>
          {milestone.kind === "new_deal"
            ? "Nueva postulación en el embudo"
            : "Hito de cambio de etapa"}
        </span>
        <span className="text-muted-foreground/50">·</span>
        <span className="normal-case font-medium text-foreground truncate max-w-[280px]">
          {milestone.dealName}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {milestone.fromLabel ? (
          <>
            <span className="inline-flex items-center rounded-md border border-border bg-background/80 px-2 py-0.5 font-medium text-muted-foreground">
              {milestone.fromLabel}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </>
        ) : null}
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${getStageBadgeClassName(milestone.toLabel)}`}
        >
          {milestone.toLabel}
        </span>
      </div>
    </div>
  );
};
