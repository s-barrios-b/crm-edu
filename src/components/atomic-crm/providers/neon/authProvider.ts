import type { AuthProvider } from "ra-core";
import { canAccess } from "../commons/canAccess";

const IS_INITIALIZED_CACHE_KEY = "RaStore.auth.is_initialized";
const CURRENT_SALE_CACHE_KEY = "RaStore.auth.current_sale";

function getLocalStorage(): Storage | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function clearAuthCache() {
  const storage = getLocalStorage();
  storage?.removeItem(IS_INITIALIZED_CACHE_KEY);
  storage?.removeItem(CURRENT_SALE_CACHE_KEY);
}

export function markInitializedCache() {
  getLocalStorage()?.setItem(IS_INITIALIZED_CACHE_KEY, "true");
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
  const storage = getLocalStorage();
  const cachedValue = storage?.getItem(CURRENT_SALE_CACHE_KEY);
  if (cachedValue != null) {
    return JSON.parse(cachedValue);
  }

  const res = await fetch("/api/auth/me", { credentials: "include" });
  if (!res.ok) {
    return undefined;
  }
  const body = (await res.json()) as { sale?: any };
  if (!body.sale) {
    return undefined;
  }

  storage?.setItem(CURRENT_SALE_CACHE_KEY, JSON.stringify(body.sale));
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
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Invalid email or password");
      }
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
        hash.includes("#/sign-up")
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
