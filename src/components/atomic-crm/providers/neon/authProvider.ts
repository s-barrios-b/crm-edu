import type { AuthProvider } from "ra-core";
import { canAccess } from "../commons/canAccess";

const IS_INITIALIZED_CACHE_KEY = "RaStore.auth.is_initialized";
const CURRENT_SALE_CACHE_KEY = "RaStore.auth.current_sale";
const TAB_AUTH_ACTIVE_KEY = "crm_edu.tab_authenticated";
const OAUTH_PENDING_KEY = "crm_edu.oauth_pending";
const QUERY_PERSIST_CACHE_KEY = "REACT_QUERY_OFFLINE_CACHE";
const SALE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let bootInitialized = false;
let awaitingOAuthSession = false;

interface CachedSalePayload {
  sale: unknown;
  cachedAt: number;
}

function readCachedSale(session: Storage | null): unknown | undefined {
  if (!session) return undefined;
  const raw = session.getItem(CURRENT_SALE_CACHE_KEY);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as
      CachedSalePayload | Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === "object" &&
      "sale" in parsed &&
      "cachedAt" in parsed &&
      typeof parsed.cachedAt === "number"
    ) {
      if (Date.now() - parsed.cachedAt > SALE_CACHE_TTL_MS) {
        session.removeItem(CURRENT_SALE_CACHE_KEY);
        return undefined;
      }
      return parsed.sale;
    }
    return parsed;
  } catch {
    session.removeItem(CURRENT_SALE_CACHE_KEY);
    return undefined;
  }
}

function writeCachedSale(session: Storage | null, sale: unknown): void {
  if (!session) return;
  try {
    const payload: CachedSalePayload = { sale, cachedAt: Date.now() };
    session.setItem(CURRENT_SALE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

function getLocalStorage(): Storage | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function getSessionStorage(): Storage | null {
  if (typeof window !== "undefined" && window.sessionStorage) {
    return window.sessionStorage;
  }
  return null;
}

function getNavigationType(): string | undefined {
  if (
    typeof performance !== "undefined" &&
    typeof performance.getEntriesByType === "function"
  ) {
    const entries = performance.getEntriesByType("navigation");
    const first = entries?.[0] as PerformanceNavigationTiming | undefined;
    return first?.type;
  }
  return undefined;
}

function isTabAuthenticated(): boolean {
  return getSessionStorage()?.getItem(TAB_AUTH_ACTIVE_KEY) === "true";
}

function initializeTabAuthState() {
  if (bootInitialized) return;
  bootInitialized = true;

  // Always clear legacy localStorage sale cache so sessions never persist across visits
  getLocalStorage()?.removeItem(CURRENT_SALE_CACHE_KEY);

  const session = getSessionStorage();
  if (!session) return;

  // Returning from Microsoft Entra ID OAuth callback in the same tab
  if (session.getItem(OAUTH_PENDING_KEY) === "true") {
    session.removeItem(OAUTH_PENDING_KEY);
    awaitingOAuthSession = true;
    return;
  }

  // Keep session only on an explicit page reload (F5 / chunk reload) of an already logged-in tab.
  // Opening a fresh tab clears ONLY this tab's local session markers so it does NOT destroy
  // the shared HttpOnly cookie and log out other active tabs.
  const navType = getNavigationType();
  if (navType === "reload" && session.getItem(TAB_AUTH_ACTIVE_KEY) === "true") {
    return;
  }

  session.removeItem(TAB_AUTH_ACTIVE_KEY);
  session.removeItem(CURRENT_SALE_CACHE_KEY);
  getLocalStorage()?.removeItem(QUERY_PERSIST_CACHE_KEY);
}

export function markTabAuthenticated() {
  bootInitialized = true;
  awaitingOAuthSession = false;
  const session = getSessionStorage();
  session?.removeItem(OAUTH_PENDING_KEY);
  session?.setItem(TAB_AUTH_ACTIVE_KEY, "true");
}

export function clearAuthCache() {
  awaitingOAuthSession = false;
  const local = getLocalStorage();
  local?.removeItem(IS_INITIALIZED_CACHE_KEY);
  local?.removeItem(CURRENT_SALE_CACHE_KEY);
  local?.removeItem(QUERY_PERSIST_CACHE_KEY);

  const session = getSessionStorage();
  session?.removeItem(CURRENT_SALE_CACHE_KEY);
  session?.removeItem(TAB_AUTH_ACTIVE_KEY);
  session?.removeItem(OAUTH_PENDING_KEY);
}

export function markInitializedCache() {
  getLocalStorage()?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
}

export function _resetAuthProviderStateForTests() {
  bootInitialized = false;
  awaitingOAuthSession = false;
}

export async function getIsInitialized(): Promise<boolean> {
  const storage = getLocalStorage();
  const cachedValue = storage?.getItem(IS_INITIALIZED_CACHE_KEY);
  if (cachedValue != null) {
    return cachedValue === "true";
  }

  const res = await fetch("/api/init-state", { credentials: "include" });
  if (!res.ok) {
    return false;
  }
  const data = (await res.json()) as { isInitialized?: boolean };
  const isInitialized = Boolean(data.isInitialized);

  if (isInitialized) {
    storage?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
  }

  return isInitialized;
}

const getSale = async () => {
  initializeTabAuthState();

  if (!isTabAuthenticated() && !awaitingOAuthSession) {
    return undefined;
  }

  const session = getSessionStorage();
  if (isTabAuthenticated()) {
    const cachedSale = readCachedSale(session);
    if (cachedSale !== undefined) {
      return cachedSale as any;
    }
  }

  const res = await fetch("/api/auth/me", { credentials: "include" });
  if (!res.ok) {
    awaitingOAuthSession = false;
    session?.removeItem(TAB_AUTH_ACTIVE_KEY);
    session?.removeItem(CURRENT_SALE_CACHE_KEY);
    return undefined;
  }
  const body = (await res.json()) as { sale?: any };
  if (!body.sale) {
    awaitingOAuthSession = false;
    session?.removeItem(TAB_AUTH_ACTIVE_KEY);
    session?.removeItem(CURRENT_SALE_CACHE_KEY);
    return undefined;
  }

  markTabAuthenticated();
  writeCachedSale(session, body.sale);
  return body.sale;
};

export const getAuthProvider = (): AuthProvider => {
  return {
    login: async (params: {
      email?: string;
      password?: string;
      microsoft?: boolean;
    }) => {
      if (params?.microsoft) {
        clearAuthCache();
        bootInitialized = true;
        getSessionStorage()?.setItem(OAUTH_PENDING_KEY, "true");
        window.location.href = "/api/auth/microsoft";
        return;
      }

      clearAuthCache();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: params.email,
          password: params.password,
        }),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(err.message || "Invalid email or password");
      }

      markTabAuthenticated();
    },

    logout: async () => {
      clearAuthCache();
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      }).catch(() => undefined);
    },

    checkError: async (error: any) => {
      const status = error?.status;
      if (status === 401) {
        clearAuthCache();
        throw error;
      }
    },

    checkAuth: async () => {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (
        path === "/set-password" ||
        hash.includes("#/set-password") ||
        path === "/forgot-password" ||
        hash.includes("#/forgot-password") ||
        path === "/sign-up" ||
        hash.includes("#/sign-up") ||
        path === "/interesado" ||
        hash.includes("#/interesado")
      ) {
        return;
      }

      const isInitialized = await getIsInitialized();
      if (!isInitialized) {
        clearAuthCache();
        throw {
          redirectTo: "/sign-up",
          message: false,
        };
      }

      const sale = await getSale();
      if (!sale) {
        throw { redirectTo: "/login", message: false };
      }
    },

    getIdentity: async () => {
      const sale = await getSale();
      if (sale == null) {
        throw new Error("Not authenticated");
      }
      return {
        id: sale.id,
        fullName: `${sale.first_name} ${sale.last_name}`,
        avatar: sale.avatar?.src,
      };
    },

    canAccess: async (params) => {
      const isInitialized = await getIsInitialized();
      if (!isInitialized) return false;

      const sale = await getSale();
      if (sale == null) return false;

      const role = sale.administrator ? "admin" : "user";
      return canAccess(role, params);
    },
  };
};
