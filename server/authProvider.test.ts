import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetAuthProviderStateForTests,
  clearAuthCache,
  getAuthProvider,
} from "../src/components/atomic-crm/providers/neon/authProvider.js";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function mockNavigationType(type: string) {
  vi.stubGlobal("performance", {
    getEntriesByType: vi.fn().mockReturnValue([{ type }]),
  });
}

describe("neon authProvider fresh-visit login enforcement", () => {
  let localStorageMock: Storage;
  let sessionStorageMock: Storage;

  beforeEach(() => {
    _resetAuthProviderStateForTests();
    localStorageMock = createMemoryStorage();
    sessionStorageMock = createMemoryStorage();
    localStorageMock.setItem("RaStore.auth.is_initialized", "true");

    vi.stubGlobal("window", {
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      location: {
        pathname: "/",
        hash: "",
        href: "https://crm-edu-maest-doct.vercel.app/",
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("forces login on a fresh navigation without calling global /api/auth/logout (preserves other tabs)", async () => {
    mockNavigationType("navigate");
    localStorageMock.setItem(
      "RaStore.auth.current_sale",
      JSON.stringify({ id: 1, first_name: "Old", last_name: "User" }),
    );
    sessionStorageMock.setItem("crm_edu.tab_authenticated", "true");

    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const authProvider = getAuthProvider();
    await expect(authProvider.checkAuth({})).rejects.toEqual({
      redirectTo: "/login",
      message: false,
    });

    expect(localStorageMock.getItem("RaStore.auth.current_sale")).toBeNull();
    expect(sessionStorageMock.getItem("crm_edu.tab_authenticated")).toBeNull();
    // Must NOT log out other active tabs sharing the HttpOnly cookie
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.anything(),
    );
  });

  it("authenticates the current tab after email/password login and preserves it on reload", async () => {
    mockNavigationType("navigate");
    const sale = {
      id: 7,
      first_name: "Admin",
      last_name: "CRM",
      administrator: true,
    };

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === "/api/auth/logout") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === "/api/auth/login") {
        return new Response(JSON.stringify({ sale }), { status: 200 });
      }
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ authenticated: true, sale }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ isInitialized: true }), {
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const authProvider = getAuthProvider();
    await expect(authProvider.checkAuth({})).rejects.toEqual({
      redirectTo: "/login",
      message: false,
    });

    await authProvider.login({ email: "admin@cuc.edu.co", password: "secret" });
    await expect(authProvider.checkAuth({})).resolves.toBeUndefined();

    // Simulate F5 reload inside the same tab
    _resetAuthProviderStateForTests();
    mockNavigationType("reload");
    await expect(authProvider.checkAuth({})).resolves.toBeUndefined();

    clearAuthCache();
  });

  it("accepts the session right after returning from Microsoft OAuth in the same tab", async () => {
    mockNavigationType("navigate");
    sessionStorageMock.setItem("crm_edu.oauth_pending", "true");

    const sale = {
      id: 9,
      first_name: "Docente",
      last_name: "CUC",
      administrator: false,
    };
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ authenticated: true, sale }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ isInitialized: true }), {
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const authProvider = getAuthProvider();
    await expect(authProvider.checkAuth({})).resolves.toBeUndefined();
    expect(sessionStorageMock.getItem("crm_edu.oauth_pending")).toBeNull();
    expect(sessionStorageMock.getItem("crm_edu.tab_authenticated")).toBe(
      "true",
    );
  });

  it("allows unauthenticated access to the public /#/interesado Web-to-Lead page", async () => {
    mockNavigationType("navigate");
    vi.stubGlobal("window", {
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      location: {
        pathname: "/",
        hash: "#/interesado",
        href: "https://crm-edu-maest-doct.vercel.app/#/interesado",
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const authProvider = getAuthProvider();
    await expect(authProvider.checkAuth({})).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
