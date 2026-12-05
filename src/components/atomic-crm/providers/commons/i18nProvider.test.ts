import { afterEach, describe, expect, it, vi } from "vitest";
import { getInitialLocale, i18nProvider } from "./i18nProvider";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("i18nProvider", () => {
  it("registers es, en and fr locales", () => {
    expect(i18nProvider.getLocales?.()).toEqual([
      { locale: "es", name: "Español" },
      { locale: "en", name: "English" },
      { locale: "fr", name: "Français" },
    ]);
  });

  it("translates core UI keys in spanish", async () => {
    await i18nProvider.changeLocale("es");

    expect(i18nProvider.translate("ra.page.dashboard")).toBe("Inicio");
    expect(
      i18nProvider.translate("resources.contacts.name", { smart_count: 2 }),
    ).toBe("Contactos");
    expect(i18nProvider.translate("crm.dashboard.latest_activity")).toBe(
      "Actividad reciente",
    );
    expect(i18nProvider.translate("crm.dashboard.upcoming_tasks")).toBe(
      "Próximas tareas",
    );
    expect(i18nProvider.translate("crm.language")).toBe("Idioma");
  });

  it("translates the language key in french", async () => {
    await i18nProvider.changeLocale("fr");

    expect(i18nProvider.translate("crm.language")).toBe("Langue");
  });

  it("falls back to spanish for unknown locales", async () => {
    await i18nProvider.changeLocale("pt");

    expect(i18nProvider.translate("crm.language")).toBe("Idioma");
  });

  it("uses customized password reset overrides for es, en and fr", async () => {
    await i18nProvider.changeLocale("es");
    expect(i18nProvider.translate("ra-supabase.auth.password_reset")).toBe(
      "Revisa tu correo electrónico para ver el mensaje de restablecimiento de contraseña.",
    );

    await i18nProvider.changeLocale("en");
    expect(i18nProvider.translate("ra-supabase.auth.password_reset")).toBe(
      "Check your emails for a Reset Password message.",
    );

    await i18nProvider.changeLocale("fr");
    expect(i18nProvider.translate("ra-supabase.auth.password_reset")).toBe(
      "Consultez vos emails pour trouver le message de reinitialisation du mot de passe.",
    );
  });

  it("uses browser french locale when available", () => {
    vi.stubGlobal("navigator", {
      language: "fr-FR",
      languages: ["fr-FR", "en-US"],
    });

    expect(getInitialLocale()).toBe("fr");
  });

  it("defaults to spanish for es and en browsers", () => {
    vi.stubGlobal("navigator", {
      language: "en-US",
      languages: ["en-US"],
    });

    expect(getInitialLocale()).toBe("es");
  });
});
