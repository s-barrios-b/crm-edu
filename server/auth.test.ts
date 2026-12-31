import { describe, expect, it } from "vitest";
import {
  clearSessionCookie,
  createSessionCookie,
  handleAuthRoute,
} from "./auth.js";

describe("server/auth session cookies", () => {
  it("creates a session-only cookie without Max-Age", async () => {
    const req = new Request(
      "https://crm-edu-maest-doct.vercel.app/api/auth/login",
    );
    const cookie = await createSessionCookie("user-123", req);

    expect(cookie).toContain("crm_edu_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain("Max-Age=");
  });

  it("clears the session cookie with Max-Age=0", () => {
    const req = new Request(
      "https://crm-edu-maest-doct.vercel.app/api/auth/logout",
    );
    const cookie = clearSessionCookie(req);

    expect(cookie).toContain("crm_edu_session=");
    expect(cookie).toContain("Max-Age=0");
  });

  it("keeps Microsoft OAuth endpoints disabled (404) unless MICROSOFT_SSO_ENABLED=true", async () => {
    const prev = process.env.MICROSOFT_SSO_ENABLED;
    delete process.env.MICROSOFT_SSO_ENABLED;
    try {
      const startRes = await handleAuthRoute(
        new Request("https://crm-edu-maest-doct.vercel.app/api/auth/microsoft"),
        "/microsoft",
      );
      expect(startRes.status).toBe(404);

      const cbRes = await handleAuthRoute(
        new Request(
          "https://crm-edu-maest-doct.vercel.app/api/auth/microsoft/callback?code=abc&state=xyz",
        ),
        "/microsoft/callback",
      );
      expect(cbRes.status).toBe(404);
    } finally {
      if (prev !== undefined) process.env.MICROSOFT_SSO_ENABLED = prev;
    }
  });
});
