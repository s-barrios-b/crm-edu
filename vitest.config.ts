import path from "node:path";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Three test projects:
//   - "app":     React/DOM unit tests, run in headless Chromium (Playwright).
//   - "scripts": Node tests for build/deploy scripts in scripts/.
//   - "server":  Node tests for Vercel serverless API & Neon/R2 helpers in server/.
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react(), tailwindcss()],
        optimizeDeps: {
          exclude: ["playwright", "playwright-core"],
        },
        resolve: {
          preserveSymlinks: true,
          dedupe: ["react-router", "react-router-dom"],
          alias: {
            "@": path.resolve(import.meta.dirname, "./src"),
          },
        },
        test: {
          name: "app",
          globals: true,
          setupFiles: ["./src/index.css", "./src/test/setup.ts"],
          expect: { poll: { timeout: 5000 } },
          browser: {
            headless: true,
            provider: playwright(),
            enabled: true,
            viewport: { width: 1280, height: 800 },
            instances: [
              {
                browser: "chromium",
                ...(process.env.CI && {
                  launch: { channel: "chromium-headless-shell" },
                }),
              },
            ],
            commands: {
              async setTimezone({ context, page }, timezoneId: string) {
                const session = await context.newCDPSession(page);
                await session.send("Emulation.setTimezoneOverride", {
                  timezoneId,
                });
                await session.detach();
              },
            },
          },
          exclude: ["**/node_modules/**", "scripts/**", "server/**"],
          server: {
            deps: {
              external: [/playwright/],
            },
          },
        },
      },
      {
        test: {
          name: "scripts",
          environment: "node",
          include: ["scripts/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "server",
          environment: "node",
          include: ["server/**/*.test.ts"],
        },
      },
    ],
  },
});
