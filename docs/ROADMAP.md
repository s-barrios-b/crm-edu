# Roadmap — `crm-edu`

Plan de evolución del CRM educativo organizado por fases y bloques grandes de trabajo.

**Última actualización:** 2026-12-30

---

## Fase 1 — Base Operativa y Migración Serverless (Completada)
- [x] Migración desde Supabase a **Neon PostgreSQL** + una sola Serverless Function en Vercel (`api/index.ts`).
- [x] Autenticación por sesión y endurecimiento del seed de administrador.
- [x] Almacenamiento privado en **Cloudflare R2** con cuota dura de **9 GB**.
- [x] Cola FIFO en frontend (`requestQueue.ts`) para resiliencia con Neon y Vercel Hobby.
- [x] Localización completa al español.

## Fase 2 — Proceso de Admisiones de Posgrados (Completada)
- [x] Embudo educativo para **Maestría en Educación** y **Doctorado en Educación**.
- [x] Tabla de contactos esencial (7 columnas) e hitos visuales en notas.
- [x] Captación pública Web-to-Lead (`/interesado`) con asignación Round-Robin.
- [x] Checklist documental sobre R2 y reportes consolidados con gráficas Nivo.
- [x] Comunicación integrada: correo enriquecido (`DOMPurify`), plantillas por etapa, Cal.com API v2 y WhatsApp.
- [x] Gestión de **Periodos / Cohortes (`/periods`)** con protección de escritura en periodos cerrados (`server/periodGuard.ts`).
- [x] Sugerencias automáticas de tareas por etapa (`nextStepSuggestions.ts`).
- [x] Sincronización en tiempo real con **Pusher (`mt1`)** y `BroadcastChannel`.
- [x] Estandarización de interfaz institucional suave (`soft-institutional-ui`).

## Fase 2.5 — Remediación de Auditoría Técnica (Seguridad, Integridad y UI/UX) (En curso)

Plan priorizado derivado de la auditoría integral (Backend, Frontend, FE↔BE y diseño UI/móvil). *Nota (drift report 2026-12-30): los ítems `[x]` de esta fase están implementados en el árbol de trabajo de `dev` (48 archivos modificados + `server/security.ts` y `server/security.test.ts` sin commit todavía).*

### Prioridad 1 — Crítica (Completada en working tree)
- [x] **Cerrar escalación de privilegios en `/api/data/sales`:** `"sales"` retirado de `WRITABLE_RESOURCES` (`server/queryBuilder.ts`), rechazado con `405` y cubierto en `server/security.test.ts`.
- [x] **Reemplazar validación OTP basada en JWT:** OTP persistido en `public.register_otps` con HMAC-SHA256 + sal aleatoria, TTL 10 min, máx. 5 intentos y consumo atómico en transacción (`server/auth.ts`, `neon/schema.sql`).
- [x] **Eliminar backdoor de administrador y cerrar auto-registro abierto:** Correo fijo retirado de `server/auth.ts`; registro público cerrado salvo `PUBLIC_SIGNUP_ENABLED=true` + `ALLOWED_EMAIL_DOMAIN`; `/api/auth/signup` retirado (`410`).

### Prioridad 2 — Alta (Completada en working tree)
- [x] **Cerrar IDOR en `DELETE /api/storage/*`:** Exige rol admin o propiedad `sales_id` y rechaza con `409` si tiene referencias en `contact_notes`, `deal_notes` o `applicant_checklist` (`server/routes/storageRoutes.ts`).
- [x] **Corregir Host Header Injection, CSRF y headers HTTP:** `getCanonicalBaseUrl()` (`server/security.ts`), validación `Origin`/`Sec-Fetch-Site` en `server/router.ts` y headers + CSP en `vercel.json`.
- [x] **Extender `PeriodGuard` a todas las lecturas de backend:** Visibilidad aplicada en `contacts`, `contact_notes`, `deal_notes`, `tasks`, `activity_log`, `getOne`, `getMany`, `global-search`, `reports/summary`, `checklist`, `audit` y `sync/events`.
- [x] **Migrar Pusher a canal privado autenticado (`private-crm-edu`):** `POST /api/pusher/auth` y `signPusherChannelAuth` (`server/pusher.ts`, `server/routes/syncRoutes.ts`, `useRealtimeSync.ts`).
- [x] **Implementar rate limiting distribuido en auth y `crypto.scrypt` asíncrono:** `public.auth_rate_limits` + `checkDistributedRateLimit()` (`server/security.ts`) y `hashPasswordAsync`/`verifyPasswordAsync` (`server/auth.ts`).
- [x] **Corregir cierre de sesión multi-pestaña, `RichEmailEditor` y Kanban:** `authProvider.ts` deja de invocar `/api/auth/logout` al abrir nueva pestaña (con TTL 5 min y `try/catch`); `prevHtmlModeRef` preserva HTML en `RichEmailEditor.tsx`; `DealListContent.tsx` usa estado inmutable, reversión y `POST /api/rpc/reorder-deals`.
- [x] **Paridad móvil y RBAC UI:** `<PeriodProvider>` y `useRealtimeSync()` montados en `MobileLayout.tsx`; `viewport-fit=cover`, `interactive-widget=resizes-content` y `theme-color` claro/oscuro en `index.html`; `calc()`/safe-area corregido en `MobileNavigation.tsx`; `<CanAccess ... accessDenied>` en `SettingsPage.tsx` y `PeriodsPage.tsx`.

### Prioridad 3 — Media (Parcial — faltan ítems de rendimiento, `fetch` y primitivos UI)
- [x] **Transacciones y Web-to-Lead:** `BEGIN`/`COMMIT` en `auth_users+sales` (`auth.ts`, `usersRoutes.ts`), `deletion_requests`, `periods.is_default` y `/api/public/leads`; `deals.period` desde `cohorte` validada; `zod` en backend y validación de `programaPosgrado` en `PublicLeadFormPage.tsx`.
- [x] **DDL de índices, vectorización parcial y timeouts externos:** Índices GIN/B-tree/único parcial añadidos en `neon/schema.sql`; vectorización en `periodGuard.ts` (`updateMany`) y `storage.ts` (`unnest`); `AbortSignal.timeout` en R2, Resend, Cal.com, OAuth y Pusher (desacoplado en `audit.ts`).
- [ ] **Aplicar SQL y completar rendimiento BD:** Ejecutar los cambios de `neon/schema.sql` (`register_otps`, `auth_rate_limits`, índices `BE-15`, `uq_periods_single_default`) en Neon; mover agregaciones de `reports/summary` (`server/routes/reportsRoutes.ts`) de JS a SQL; vectorizar `isEntityReadableBySale` en `global-search` (`dataRoutes.ts`) y `sync/events` (`syncRoutes.ts`) para eliminar consultas por fila.
- [x] **Sanitización y privacidad:** Mensajes genéricos en `500`/`502`, `sanitizeServerEmailHtml` en servidor (`integrations.ts`, `templatesRoutes.ts`), protección CSV Formula Injection (`safeExcelText.ts` en `ConsolidatedReportsPage.tsx`) y logs de OTP/reset deshabilitados en producción.
- [x] **Capa cliente y estabilidad (completado):** `neonQueuedFetch` en `ContactCalBookingDialog`, `ContactChecklistPanel`, `ContactWhatsAppDialog`, `useRealtimeSync`, `ConsolidatedReportsPage`, `PeriodsPage` y `PeriodContext`; eliminado fallback `"2026-2"` en `PeriodContext`; `res.ok` en `ContactWhatsAppDialog`; estados de error con `Reintentar` en `ContactChecklistPanel`, `ConsolidatedReportsPage` y `PeriodsPage`; `onError` en `toggleMutation`; `period` persistido en `saved_views`; `AbortController` en `ContactCalBookingDialog`; `try/catch` + TTL 5 min en `authProvider.ts`; RPC transaccional `POST /api/rpc/reorder-deals`; `window.confirm` + `aria-label` en `PeriodsPage` y `aria-label` en `RichEmailEditor`.
- [ ] **Capa cliente pendiente:** Enrutar `fetch()` directos restantes por `neonQueuedFetch` (`EmailTemplatesManager.tsx`, `ContactEmailDialog.tsx`, `DeletionRequestsPage.tsx`, `PublicLeadFormPage.tsx`); estabilizar invocaciones por defecto de providers en `CRM.tsx`; revisar `updateConfiguration` en `dataProvider.ts`; añadir diálogo de confirmación y `aria-label` al borrado en `EmailTemplatesManager.tsx`.
- [x] **Pulido UI y móvil nativo (completado):** `button.tsx` (`rounded-lg`, `focus-visible:ring-2 focus-visible:ring-ring/30`, `active:scale-[0.97]`, sin `transition-all`), `sheet.tsx` (`overscroll-contain`, `ease-out`, `motion-reduce`), `DealCard.tsx` (`min-w-0`, `shrink-0`, `line-clamp-2`, `title`, sin `transition-all`), `DealListContent.tsx` (`overflow-x-auto`), `ContactChecklistPanel.tsx` (`scaleX` + `ease-out` + `motion-reduce`), `Header.tsx` (`min-w-0`, `shrink-0`, `overflow-x-auto`) y `src/index.css` (`-webkit-tap-highlight-color: transparent`, `@media (pointer: coarse)` 16px, `prefers-reduced-motion`).
- [ ] **Primitivos base pendientes (`soft-institutional-ui`):** Alinear `select.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `dialog.tsx` e `input.tsx` (`rounded-xl`/`rounded-lg`, `rounded-md` en ítems, `focus-visible:ring-2 focus-visible:ring-ring/30`, `motion-reduce`).

### Prioridad 4 — Baja (Parcial)
- [x] **Endurecimiento menor de backend (completado):** `try/catch` en `parseCookies` y `parseJsonBody`; evitar enumeración `409` en `/register/request-code`; `"periods"`/`"saved_views"` en `VALID_AUDIT_ENTITIES`; auditoría en `updateMany`; chequeo de `applicant_checklist` antes de limpiar R2 en `deletionRequestsRoutes.ts`; `/api/auth/signup` retirado (`410`); `.env.example` documentado y `CAL_USERNAME`/`GMAIL_USER` personales eliminados.
- [ ] **Limpieza menor de backend pendiente:** Mover `faker` y `@types/faker` a `devDependencies` en `package.json`; limpieza segura R2 en lote para adjuntos de `applicant_checklist`.
- [x] **Accesibilidad, fuentes y bundle FE (completado):** Landmarks/`<h1>` corregidos en `Header.tsx` y `SignupPage.tsx`; `htmlFor`/`aria-label` en `PeriodsPage.tsx` y `RichEmailEditor.tsx`; `tabular-nums` + `Intl.NumberFormat("es-CO")` en KPIs principales de `ConsolidatedReportsPage.tsx`; `min-h-dvh` en `LoginPage.tsx`, `PublicLeadFormPage.tsx` y `SignupPage.tsx`; `@import "@fontsource-variable/inter"` eliminado de `src/index.css`; `sourcemap: "hidden"` en `vite.config.ts`; backoff exponencial en `useRealtimeSync.ts`.
- [ ] **Limpieza FE pendiente:** Retirar `@fontsource-variable/inter` de `package.json`; vincular `htmlFor` en `EmailTemplatesManager.tsx`; reforzar validaciones cliente en `SetPasswordPage.tsx` y `ForgotPasswordPage.tsx`.

## Fase 2.6 — Integración Incremental de Drizzle ORM (Planificado)

Migración por olas bajo patrón *Strangler Fig* detallada en [docs/SDD.md](./SDD.md) (§10), manteniendo `queryBuilder.ts` / `dataRoutes.ts`, `GET /api/init-state` y `server/integrations.ts` en `getDb()`.

- [x] **Ola 0 — Prerrequisito de seguridad (completada en working tree):** `BE-01` (`/api/data/sales`) y `BE-03` (backdoor admin / auto-registro abierto) cerrados con tests en `server/security.test.ts`. *(Pendiente commit y verificación manual de `tsc --noEmit -p tsconfig.node.json` / `npm run test:server`.)*
- [ ] **Ola 1 — Fundación y baseline (`BE-02` y DDL `BE-15` ya en working tree):** Instalar `drizzle-orm`, `drizzle-kit` y `pg` (`devDependency`); fijar `"engines": { "node": ">=22.0.0" }`; crear `drizzle.config.ts`, `server/db/schema/*` (`citext`, 6 `fts` generadas, `jsonb[]`, `IDENTITY`, `CHECK`) y `getDrizzle()` acoplado a `resetDbPool()` + `pool.on("error")`; generar cadena `0000..0002` + `scripts/db-baseline-existing.mjs` + `0003_indexes_and_auth_tables.sql` (reflejando `BE-15`, `register_otps` y `auth_rate_limits` ya presentes en `neon/schema.sql`); retirar `scripts/db-migrate.mjs` y archivar `neon/schema.sql`. *Salida:* `db:migrate` limpio en Neon branch vacía **y** tras baseline en clon de prod, `drizzle-kit check`, `tsc --noEmit -p tsconfig.node.json` y smoke test de `bigint[]` (`OID 1016`) en verde.
- [ ] **Ola 2 — Rutas de dominio y auditoría:** Añadir tests de caracterización/integración (`TEST_DATABASE_URL`) y migrar `periodsRoutes.ts` (transacción `is_default`), `savedViewsRoutes.ts`, `templatesRoutes.ts`, `deletionRequestsRoutes.ts` (transacción `WHERE status = 'pending'`), `checklistRoutes.ts` y `audit.ts` (`DrizzleExecutor`). *Salida:* 0 `db.query(...)` en los módulos de la ola y contratos HTTP verificados.
- [ ] **Ola 3 — Auth, usuarios, R2 y Web-to-Lead:** Migrar `auth.ts`, `usersRoutes.ts` (transacción `auth_users + sales`, `auth_rate_limits` para `BE-07`), `publicLeadRoutes.ts` (transacción + `deals.period`) y `storage.ts` / `storageRoutes.ts` (`pg_advisory_xact_lock` dentro de `db.transaction`, sin I/O R2 dentro del lock). *Salida:* contratos HTTP y transacciones verificados en Neon branch.
- [ ] **Ola 4 — `periodGuard`, reportes, sync y cron:** Migrar `periodGuard.ts` (vectorizado con `inArray` conservando `buildPeriodVisibilityCondition` SQL para `dataRoutes.ts`), `reportsRoutes.ts` (agregaciones SQL tipadas con `COUNT(*)::int`), `cronRoutes.ts` y `syncRoutes.ts`. *Salida:* 0 regresiones de rendimiento/contratos y suite completa en verde.

## Fase 3 — Consolidación por Periodo y Contenidos (En curso)
- [x] **Sincronizar el Periodo global en Dashboard principal y Reportes:** `Dashboard.tsx`, `DealsChart.tsx` y `ConsolidatedReportsPage.tsx` (incluyendo `saved_views`) filtran por `selectedPeriod`.
- [ ] **Evaluar filtro de Periodo en widgets secundarios del Dashboard:** `HotContacts.tsx`, `TasksList.tsx` y `DashboardActivityLog.tsx` aún no consumen `usePeriodContext()`.
- [ ] Redactar, aprobar y cargar las **plantillas oficiales de correo** por cada etapa del embudo.
- [ ] **Documentación faltante:** Crear `CHANGELOG.md` (o decidir su manejo respecto a `.gitignore`) para que `ChangelogPage.tsx` muestre el historial real.

## Fase 4 — Automatización, Telemetría y Canales Externos (Por definir)
- [ ] **Telemetría de comunicaciones:** Seguimiento de mensajes de WhatsApp y envío de correos personalizados a múltiples destinatarios.
- [ ] **Formularios dinámicos (OpnForm):** Integración para aspirantes en etapa *Inscrito*.
- [ ] **Asistente / Chatbot:** Evaluación de modelos *open source* vía Ollama Cloud para apoyo a gestores o aspirantes.
