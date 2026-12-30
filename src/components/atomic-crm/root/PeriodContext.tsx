import { useQuery } from "@tanstack/react-query";
import { useCanAccess } from "ra-core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { neonQueuedFetch } from "../providers/neon/requestQueue";

export interface PeriodItem {
  id: number;
  code: string;
  name: string;
  status: "open" | "closed";
  is_default: boolean;
  allow_gestor_view_when_closed: boolean;
  allowed_sales_ids: number[];
  nb_deals?: number;
}

interface PeriodContextValue {
  periods: PeriodItem[];
  openPeriods: PeriodItem[];
  selectedPeriod: string;
  setSelectedPeriod: (code: string) => void;
  activePeriodObj: PeriodItem | undefined;
  isSelectedPeriodClosed: boolean;
  isAdmin: boolean;
  isReadOnlyForUser: boolean;
  isPeriodClosedForUser: (periodCode?: string | null) => boolean;
  isContactReadOnly: (
    contact?: {
      latest_deal_period?: string | null;
      custom_values?: Record<string, unknown>;
    } | null,
  ) => boolean;
  isDealReadOnly: (deal?: { period?: string | null } | null) => boolean;
  isPending: boolean;
}

const STORAGE_KEY = "crm_edu.selected_period";

const PeriodContext = createContext<PeriodContextValue>({
  periods: [],
  openPeriods: [],
  selectedPeriod: "",
  setSelectedPeriod: () => {},
  activePeriodObj: undefined,
  isSelectedPeriodClosed: false,
  isAdmin: false,
  isReadOnlyForUser: false,
  isPeriodClosedForUser: () => false,
  isContactReadOnly: () => false,
  isDealReadOnly: () => false,
  isPending: false,
});

export const PeriodProvider = ({ children }: { children: ReactNode }) => {
  const { canAccess: isAdmin = false } = useCanAccess({
    resource: "configuration",
    action: "edit",
  });

  const { data: periods = [], isPending } = useQuery({
    queryKey: ["periods"],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await neonQueuedFetch("/api/periods", {
        credentials: "include",
      });
      if (!res.ok) return [] as PeriodItem[];
      const body = (await res.json()) as { data?: PeriodItem[] };
      return body.data ?? [];
    },
  });

  const [selectedPeriod, setSelectedPeriodState] = useState<string>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (periods.length === 0) return;
    if (
      selectedPeriod === "all" ||
      periods.some((p) => p.code === selectedPeriod)
    ) {
      return;
    }
    const defaultPeriod =
      periods.find((p) => p.is_default)?.code ?? periods[0].code;
    setSelectedPeriodState(defaultPeriod);
    try {
      sessionStorage.setItem(STORAGE_KEY, defaultPeriod);
    } catch {
      // Ignore storage error
    }
  }, [periods, selectedPeriod]);

  const setSelectedPeriod = useCallback((code: string) => {
    setSelectedPeriodState(code);
    try {
      sessionStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage error
    }
  }, []);

  const value = useMemo<PeriodContextValue>(() => {
    const openPeriods = periods.filter((p) => p.status === "open");
    const activePeriodObj = periods.find((p) => p.code === selectedPeriod);
    const isSelectedPeriodClosed = activePeriodObj?.status === "closed";
    const hasNoOpenPeriods = periods.length > 0 && openPeriods.length === 0;
    const isReadOnlyForUser =
      !isAdmin && (isSelectedPeriodClosed || hasNoOpenPeriods);

    const isPeriodClosedForUser = (periodCode?: string | null): boolean => {
      if (isAdmin) return false;
      const code = periodCode?.trim();
      if (code) {
        const found = periods.find((p) => p.code === code);
        if (found) return found.status === "closed";
      }
      return isReadOnlyForUser;
    };

    const isContactReadOnly = (
      contact?: {
        latest_deal_period?: string | null;
        custom_values?: Record<string, unknown>;
      } | null,
    ): boolean => {
      if (isAdmin) return false;
      if (hasNoOpenPeriods) return true;
      if (selectedPeriod !== "all" && isSelectedPeriodClosed) return true;
      const dealPeriod = contact?.latest_deal_period?.trim();
      const customCohorte = String(
        contact?.custom_values?.cohorte ?? "",
      ).trim();
      const effectiveCode = dealPeriod || customCohorte;
      if (effectiveCode) {
        const found = periods.find((p) => p.code === effectiveCode);
        if (found) return found.status === "closed";
      }
      return false;
    };

    const isDealReadOnly = (
      deal?: { period?: string | null } | null,
    ): boolean => {
      if (isAdmin) return false;
      if (hasNoOpenPeriods) return true;
      if (deal?.period) {
        return isPeriodClosedForUser(deal.period);
      }
      return isReadOnlyForUser;
    };

    return {
      periods,
      openPeriods,
      selectedPeriod: selectedPeriod || "",
      setSelectedPeriod,
      activePeriodObj,
      isSelectedPeriodClosed,
      isAdmin,
      isReadOnlyForUser,
      isPeriodClosedForUser,
      isContactReadOnly,
      isDealReadOnly,
      isPending,
    };
  }, [isAdmin, isPending, periods, selectedPeriod, setSelectedPeriod]);

  return (
    <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const usePeriodContext = () => useContext(PeriodContext);
