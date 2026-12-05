import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getInitialLocale,
  i18nProvider,
} from "../src/components/atomic-crm/providers/commons/i18nProvider.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("i18nProvider Spanish default", () => {
  it("defaults to Spanish and translates navigation and dashboard keys", async () => {
    expect(getInitialLocale()).toBe("es");
    await i18nProvider.changeLocale("es");

    expect(i18nProvider.translate("ra.page.dashboard")).toBe("Inicio");
    expect(
      i18nProvider.translate("resources.contacts.name", { smart_count: 2 }),
    ).toBe("Contactos");
    expect(
      i18nProvider.translate("resources.companies.name", { smart_count: 2 }),
    ).toBe("Instituciones");
    expect(
      i18nProvider.translate("resources.deals.name", { smart_count: 2 }),
    ).toBe("Postulaciones");
    expect(i18nProvider.translate("crm.search.title")).toBe("Buscar");
    expect(i18nProvider.translate("resources.contacts.hot.title")).toBe(
      "Contactos prioritarios",
    );
    expect(i18nProvider.translate("crm.dashboard.latest_activity")).toBe(
      "Actividad reciente",
    );
    expect(i18nProvider.translate("crm.dashboard.upcoming_tasks")).toBe(
      "Próximas tareas",
    );
  });

  it("keeps English and French available when explicitly selected", async () => {
    await i18nProvider.changeLocale("en");
    expect(i18nProvider.translate("ra.page.dashboard")).toBe("Dashboard");

    await i18nProvider.changeLocale("fr");
    expect(i18nProvider.translate("crm.language")).toBe("Langue");
  });
});
