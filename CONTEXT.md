# Contexto Vivo — `crm-edu`

Bitácora operativa para retomar el trabajo rápidamente: estado actual, dónde quedamos, bloqueos y próximo paso.

**Última actualización:** 2026-12-30  
**Rama activa:** `dev` (`788e8cc1`, 12 commits adelante de `origin/dev`, con **48 archivos modificados y 2 nuevos sin commit**)  
**Producción:** `https://crm-edu-maest-doct.vercel.app/`

---

## Dónde quedamos

- **Drift Report integrado en documentación (2026-12-30):** Se contrastó `README.md`, `CONTEXT.md`, `docs/PRD.md`, `docs/ROADMAP.md` y `docs/SDD.md` contra el estado real del código (incluidos los cambios aún sin commit de Fase 2.5). Se marcaron tareas completadas y se aislaron las brechas pendientes.
- **Remediación Fase 2.5 aplicada en el árbol de trabajo (sin commit aún):**
  - **Seguridad crítica (P1) cerrada:** `sales` removido de `WRITABLE_RESOURCES` (`server/queryBuilder.ts`); OTP persistido en `public.register_otps` con HMAC-SHA256 + sal, TTL 10 min, máx. 5 intentos y consumo atómico (`server/auth.ts`, `neon/schema.sql`); backdoor admin eliminado, `/api/auth/signup` retirado (`410`) y auto-registro cerrado por defecto (`PUBLIC_SIGNUP_ENABLED=true` + `ALLOWED_EMAIL_DOMAIN`). Tests en `server/security.test.ts`.
  - **Seguridad alta (P2) cerrada:** IDOR en `DELETE /api/storage/*` (`sales_id`/admin + verificación de referencias); `getCanonicalBaseUrl` + validación CSRF (`Origin`/`Sec-Fetch-Site`) en `server/router.ts` + headers/CSP en `vercel.json`; `PeriodGuard` extendido a lecturas (`contacts`, `contact_notes`, `deal_notes`, `tasks`, `activity_log`, `getOne`, `getMany`, `global-search`, `reports/summary`, `checklist`, `audit`, `sync/events`); Pusher migrado a canal privado `private-crm-edu` con `POST /api/pusher/auth` y backoff exponencial; rate limiting distribuido en `public.auth_rate_limits` + `scrypt` asíncrono (`server/security.ts`, `server/auth.ts`).
  - **Estabilidad, móvil y RBAC (P2) cerrados:** Sesión multi-pestaña corregida con TTL de 5 min y `try/catch` (`authProvider.ts`); `RichEmailEditor` preserva contenido al alternar HTML↔Visual; Kanban inmutable con reversión y RPC transaccional `POST /api/rpc/reorder-deals`; `MobileLayout` con `PeriodProvider` + `useRealtimeSync`; `viewport-fit=cover`, `theme-color` claro/oscuro y `calc()`/safe-area corregido en `MobileNavigation.tsx`; `<CanAccess ... accessDenied>` en `SettingsPage.tsx` y `PeriodsPage.tsx`.
  - **Endurecimiento medio/bajo aplicado parcialmente:** Transacciones `BEGIN`/`COMMIT` en `auth_users+sales`, `deletion_requests`, `periods.is_default`, `/api/public/leads` (`zod` + `deals.period`); índices `BE-15` y `uq_periods_single_default` en `neon/schema.sql`; vectorización en `periodGuard.ts` (`updateMany`) y `storage.ts` (`unnest`); `AbortSignal.timeout` en integraciones; `sanitizeServerEmailHtml`, CSV seguro (`safeExcelText`), errores `500`/`502` genéricos; `neonQueuedFetch` en la mayoría de componentes; `Dashboard.tsx`, `DealsChart.tsx` y `ConsolidatedReportsPage.tsx` sincronizados con `usePeriodContext()`; `button.tsx`, `sheet.tsx`, `DealCard.tsx`, `ContactChecklistPanel.tsx`, `Header.tsx`, `SignupPage.tsx`, `src/index.css` (`prefers-reduced-motion`, `pointer: coarse` 16px, tap highlight) y `vite.config.ts` (`sourcemap: "hidden"`).
- **Plan de integración de Drizzle ORM (2026-12-30):** Diseño aprobado en [docs/SDD.md](./docs/SDD.md) (§10) y [docs/ROADMAP.md](./docs/ROADMAP.md) (Fase 2.6). *Ola 0 ya cubierta en el working tree (`server/security.ts` + `server/security.test.ts`); Olas 1–4 sin iniciar (no hay paquetes `drizzle-*`, `drizzle.config.ts` ni `server/db/`).*
- **Tablas y matrices estilo Excel (2026-12-30):** `src/lib/tableSort.ts`, `src/lib/safeExcelText.ts` y `ExcelColumnFilter.tsx` integrados en `ContactListContent.tsx` y `ConsolidatedReportsPage.tsx`.
- **UI institucional suave (`a46afe9b`, `8fddff8a`) y base previa (`bedbb6b9`, `686f8b6f`, `8a39acb3`):** Selects suaves, `server/periodGuard.ts`, `nextStepSuggestions.ts`, Pusher + `BroadcastChannel` y `ChangelogPage.tsx`.

## Bloqueos / Pendientes Reales (Drift Activo)

- **Operación y migración pendiente:**
  1. Los **48 archivos modificados + 2 untracked (`server/security.ts`, `server/security.test.ts`)** aún no están commiteados ni verificados manualmente en `dev`.
  2. Las adiciones en `neon/schema.sql` (`register_otps`, `auth_rate_limits`, índices `BE-15`, `uq_periods_single_default`) deben aplicarse en Neon.
- **Brechas de código aún pendientes (Fase 2.5 — P3/P4):**
  - **Backend / Rendimiento:** Agregaciones de `reports/summary` siguen en JS; `isEntityReadableBySale` en `global-search` y `sync/events` ejecuta 1 consulta por fila (`Promise.all`); limpieza R2 en lote para `applicant_checklist`; mover `faker`/`@types/faker` a `devDependencies`.
  - **Frontend / UI:** 4 componentes aún usan `fetch()` directo fuera de `neonQueuedFetch` (`EmailTemplatesManager.tsx`, `ContactEmailDialog.tsx`, `DeletionRequestsPage.tsx`, `PublicLeadFormPage.tsx`); primitivos `select.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `dialog.tsx` e `input.tsx` siguen con `rounded-md`/`rounded-sm` y `focus-visible:ring-3`; `EmailTemplatesManager.tsx` carece de confirmación de borrado, `aria-label` y `htmlFor`; desinstalar `@fontsource-variable/inter` de `package.json`; reforzar validación cliente en `SetPasswordPage`/`ForgotPasswordPage`; estabilizar invocaciones por defecto de providers en `CRM.tsx`; widgets `HotContacts`, `TasksList` y `DashboardActivityLog` no filtran por `selectedPeriod`.
- **Drift documental:**
  - `CHANGELOG.md` **no existe en disco** (y está en `.gitignore`), por lo que `ChangelogPage.tsx` solo muestra `# Historial de Cambios`.
  - `docs/SDD.md` existe localmente pero está ignorado en `.gitignore`.
- **Definición funcional pendiente** (no bloquean la operación actual):
  1. Redacción y aprobación final de las plantillas de correo por etapa.
  2. Alcance de telemetría para WhatsApp y envío de correos personalizados a múltiples destinatarios.
  3. Integración de chatbot con modelos *open source* de Ollama Cloud.
  4. Formularios dinámicos con OpnForm para aspirantes en etapa *Inscrito*.

## Próximo paso

1. Ejecutar verificación manual sobre los cambios sin commit de Fase 2.5 (tests, typecheck, lint, build) y aplicar el nuevo SQL de `neon/schema.sql` en Neon.
2. Cerrar los ítems pendientes de P3/P4 en [docs/ROADMAP.md](./docs/ROADMAP.md) (en especial `reports/summary` en SQL, `fetch()` → `neonQueuedFetch`, primitivos `src/components/ui/` y confirmación/ARIA en `EmailTemplatesManager.tsx`).
3. Iniciar **Ola 1** de Drizzle ORM (Fase 2.6) reflejando `register_otps`, `auth_rate_limits` e índices `BE-15` ya creados, y completar el contenido oficial de plantillas de correo por etapa (Fase 3).
