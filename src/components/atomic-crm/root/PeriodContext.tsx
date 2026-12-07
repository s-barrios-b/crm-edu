import { useQuery } from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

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
  selectedPeriod: string;
  setSelectedPeriod: (code: string) => void;
  activePeriodObj: PeriodItem | undefined;
  isSelectedPeriodClosed: boolean;
  isPending: boolean;
}

const STORAGE_KEY = "crm_edu.selected_period";

const PeriodContext = createContext<PeriodContextValue>({
  periods: [],
  selectedPeriod: "2026-2",
  setSelectedPeriod: () => {},
  activePeriodObj: undefined,
  isSelectedPeriodClosed: false,
  isPending: false,
});

export const PeriodProvider = ({ children }: { children: ReactNode }) => {
  const { data: periods = [], isPending } = useQuery({
    queryKey: ["periods"],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch("/api/periods", { credentials: "include" });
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

  const setSelectedPeriod = (code: string) => {
    setSelectedPeriodState(code);
    try {
      sessionStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage error
    }
  };

  const value = useMemo<PeriodContextValue>(() => {
    const activePeriodObj = periods.find((p) => p.code === selectedPeriod);
    return {
      periods,
      selectedPeriod: selectedPeriod || "2026-2",
      setSelectedPeriod,
      activePeriodObj,
      isSelectedPeriodClosed: activePeriodObj?.status === "closed",
      isPending,
    };
  }, [isPending, periods, selectedPeriod]);

  return (
    <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const usePeriodContext = () => useContext(PeriodContext);
