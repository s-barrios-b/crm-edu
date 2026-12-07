import { Lock } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Notification } from "@/components/admin/notification";
import { Error } from "@/components/admin/error";
import { Skeleton } from "@/components/ui/skeleton";

import { DataImportProvider } from "../dataImport/DataImportProvider";
import { useRealtimeSync } from "../misc/useRealtimeSync";
import { PeriodProvider, usePeriodContext } from "../root/PeriodContext";
import { useConfigurationLoader } from "../root/useConfigurationLoader";
import Header from "./Header";

const ClosedPeriodBanner = () => {
  const { isReadOnlyForUser, selectedPeriod, activePeriodObj } =
    usePeriodContext();
  if (!isReadOnlyForUser) return null;

  const periodLabel =
    selectedPeriod !== "all"
      ? `Periodo ${activePeriodObj?.code ?? selectedPeriod}`
      : "Periodos actuales";

  return (
    <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-1.5 text-xs">
      <div className="max-w-screen-xl mx-auto flex items-center justify-center gap-2 text-center font-medium">
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span>
          {periodLabel} cerrado — Modo solo lectura (consulta). Solo los
          administradores pueden crear o modificar registros.
        </span>
      </div>
    </div>
  );
};

export const Layout = ({ children }: { children: ReactNode }) => {
  useConfigurationLoader();
  useRealtimeSync();
  return (
    <PeriodProvider>
      <DataImportProvider>
        <Header />
        <ClosedPeriodBanner />
        <main className="max-w-screen-xl mx-auto p-4" id="main-content">
          <ErrorBoundary FallbackComponent={Error}>
            <Suspense
              fallback={<Skeleton className="h-12 w-12 rounded-full" />}
            >
              {children}
            </Suspense>
          </ErrorBoundary>
        </main>
        <Notification />
      </DataImportProvider>
    </PeriodProvider>
  );
};
