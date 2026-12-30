# Contexto Vivo — `crm-edu`

Bitácora operativa para retomar el trabajo rápidamente: estado actual, dónde quedamos, bloqueos y próximo paso.

**Última actualización:** 2026-12-30  
**Rama activa:** `dev` (12 commits adelante de `origin/dev` + cambios locales sin commitear)  
**Producción:** `https://crm-edu-maest-doct.vercel.app/`

---

## Dónde quedamos

- **Remediación de auditoría de seguridad, backend y UI/UX (2026-12-30 — pendiente verificación manual):** Se aplicaron en código los hallazgos **Críticos**, **Altos** y buena parte de **Medios/Bajos** de la Fase 2.5 (ver detalle en [docs/SDD.md](./docs/SDD.md) §9 y [docs/ROADMAP.md](./docs/ROADMAP.md)): cierre de `/api/data/sales`, OTP en `public.register_otps`, eliminación del admin fijo, cierre de auto-registro por defecto, retiro de `/api/auth/signup`, `server/security.ts` (CSRF, origen canónico, rate limiting distribuido y sanitización HTML de servidor), `vercel.json` con headers + CSP, IDOR de R2, `PeriodGuard` en lecturas y reportes, canal privado Pusher `private-crm-edu` + `POST /api/pusher/auth`, transacciones `BEGIN`/`COMMIT`, `POST /api/rpc/reorder-deals`, `zod` + `deals.period` en Web-to-Lead, timeouts externos, sesión multi-pestaña segura, `RichEmailEditor`, Kanban inmutable con reversión, paridad móvil (`MobileLayout`/`MobileNavigation`/`index.html`), `<CanAccess>` en `SettingsPage`/`PeriodsPage`, `prefers-reduced-motion`, `sourcemap: "hidden"` y sincronización del periodo global en `Dashboard`, `DealsChart` y `ConsolidatedReportsPage`.
- **Pruebas añadidas/actualizadas (sin ejecutar):** `server/security.test.ts` (nuevo) y actualización de `server/authProvider.test.ts` para sesión multi-pestaña.
- **Reglas de agente (`AGENTS.md`):** Copiado desde `bektrack` (sin bloque de Next.js) y actualizado para exigir comandos de verificación concatenados en una sola línea con `&&`. Sigue ignorado por `.gitignore`.
- **Plan de integración de Drizzle ORM (2026-12-30):** Plan incremental (*Strangler Fig* en 4 olas sobre el `Pool` existente de Neon) incorporado en [docs/SDD.md](./docs/SDD.md) (§10) y [docs/ROADMAP.md](./docs/ROADMAP.md) (Fase 2.6).
- **Tablas y matrices estilo Excel (2026-12-30):** Motor de ordenamiento múltiple (`src/lib/tableSort.ts`), exportación segura (`src/lib/safeExcelText.ts`) y autofiltros por columna (`ExcelColumnFilter.tsx`) en `ContactListContent` y `ConsolidatedReportsPage`.
- **Infraestructura:** 1 sola Serverless Function en Vercel (`api/index.ts` → `server/router.ts`), Neon PostgreSQL *pooled* y Cloudflare R2 con límite estricto de 9 GB.

## Bloqueos / Pendientes por definir

- **Verificación manual y migración pendientes (a ejecutar por el usuario):**
  1. Ejecutar `npm run db:migrate` en Neon para crear `public.register_otps`, `public.auth_rate_limits` e índices `BE-15` (y configurar `APP_BASE_URL` y `DIRECT_DATABASE_URL` en Vercel).
  2. Correr `npx tsc --noEmit -p tsconfig.node.json && npm run typecheck && npm run test:server && npm run lint && npm run build`.
- **Deuda técnica menor pendiente:** agregaciones restantes de `reports/summary` en SQL, limpieza R2 en lote en `deleteMany`, revisión de `updateConfiguration` / `QueryClient` en `CRM.tsx`, validaciones cliente en `SetPasswordPage`/`ForgotPasswordPage`, mover `faker` a `devDependencies`, pulido residual en primitivos de `src/components/ui/` y ejecución de la migración Drizzle ORM (Fase 2.6).
- **Definición funcional pendiente** (no bloquean la operación actual):
  1. Redacción y aprobación final de las plantillas de correo por etapa.
  2. Alcance de telemetría para WhatsApp y envío de correos personalizados a múltiples destinatarios.
  3. Integración de chatbot con modelos *open source* de Ollama Cloud.
  4. Formularios dinámicos con OpnForm para aspirantes en etapa *Inscrito*.

## Próximo paso

1. Ejecutar la verificación manual y la migración SQL en Neon (`npm run db:migrate`, `tsc`, `typecheck`, `test:server`, `lint`, `build`).
2. Configurar `APP_BASE_URL` (y `DIRECT_DATABASE_URL` si se avanza con Drizzle ORM) en Vercel.
3. Continuar con la Fase 2.6 (Drizzle ORM — Ola 1) o la redacción oficial de plantillas de correo por etapa (Fase 3).
