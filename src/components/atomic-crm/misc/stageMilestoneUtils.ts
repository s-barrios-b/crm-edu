export interface StageMilestone {
  kind: "stage_change" | "new_deal";
  dealName: string;
  fromLabel?: string;
  toLabel: string;
}

export function parseStageMilestone(
  text?: string | null,
): StageMilestone | null {
  if (!text) return null;
  const trimmed = text.trim();

  const changeMatch = trimmed.match(
    /^🎯\s*\[CAMBIO DE ETAPA\]\s*(.+?)\s*\|\s*(.+?)\s*→\s*(.+)$/,
  );
  if (changeMatch) {
    return {
      kind: "stage_change",
      dealName: changeMatch[1].trim(),
      fromLabel: changeMatch[2].trim(),
      toLabel: changeMatch[3].trim(),
    };
  }

  const newMatch = trimmed.match(
    /^🎯\s*\[NUEV[OA]\s+(?:POSTULACIÓN|PROCESO)\]\s*(.+?)\s*\|\s*Etapa inicial:\s*(.+)$/,
  );
  if (newMatch) {
    return {
      kind: "new_deal",
      dealName: newMatch[1].trim(),
      toLabel: newMatch[2].trim(),
    };
  }

  return null;
}

export function getStageBadgeClassName(stageOrLabel?: string | null): string {
  const norm = (stageOrLabel ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (norm.includes("matriculado")) {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300";
  }
  if (norm.includes("admitido")) {
    return "border-teal-500/40 bg-teal-500/15 text-teal-800 dark:text-teal-300";
  }
  if (norm.includes("inscrito") || norm.includes("postulado")) {
    return "border-indigo-500/40 bg-indigo-500/15 text-indigo-800 dark:text-indigo-300";
  }
  if (norm.includes("entrevista")) {
    return "border-blue-500/40 bg-blue-500/15 text-blue-800 dark:text-blue-300";
  }
  if (norm.includes("contactado")) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300";
  }
  if (norm.includes("perdido") || norm.includes("no interesado")) {
    return "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300";
  }
  return "border-primary/30 bg-primary/10 text-primary";
}
