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

## Fase 2.5 — Remediación de Auditoría Técnica (Seguridad, Integridad y UI/UX) (Implementada en código; pendiente verificación manual)

Plan priorizado derivado de la auditoría integral (Backend, Frontend, FE↔BE y diseño UI/móvil):

### Prioridad 1 — Crítica (implementado en código; pendiente verificación manual y `db:migrate`)
- [x] **Cerrar escalación de privilegios en `/api/data/sales`:** Retirado `"sales"` de `WRITABLE_RESOURCES` (`server/queryBuilder.ts`).
- [x] **Reemplazar validación OTP basada en JWT:** Persistido en `public.register_otps` con HMAC-SHA256 + sal aleatoria, expiración ≤10 min y máx. 5 intentos; eliminado `codeHash` del JWT (`server/auth.ts`, `neon/schema.sql`).
- [x] **Eliminar backdoor de administrador y cerrar auto-registro abierto:** Retirado correo fijo en `server/auth.ts`; registro público cerrado salvo `PUBLIC_SIGNUP_ENABLED=true` (+ `ALLOWED_EMAIL_DOMAIN`).

### Prioridad 2 — Alta (implementado en código; pendiente verificación manual)
- [x] **Cerrar IDOR en `DELETE /api/storage/*`:** Exige admin o propietario (`storage_objects.sales_id`) y rechaza (`409`) archivos referenciados (`server/routes/storageRoutes.ts`).
- [x] **Corregir Host Header Injection, CSRF y headers HTTP:** `getCanonicalBaseUrl` (`APP_BASE_URL`) en `server/security.ts`/`auth.ts`/`usersRoutes.ts`, validación `Origin`/`Sec-Fetch-Site` en `server/router.ts` y headers + CSP en `vercel.json`.
- [x] **Extender `PeriodGuard` a todas las lecturas de backend:** Aplicado en `list` (`contacts`, `contact_notes`, `deal_notes`, `tasks`, `activity_log`), `getOne`, `getMany`, `global-search`, `reports/summary`, `checklist`, `audit` y `sync/events`.
- [x] **Migrar Pusher a canal privado autenticado (`private-crm-edu`):** Creado `POST /api/pusher/auth` validando sesión `HttpOnly` (`server/pusher.ts`, `server/audit.ts`, `server/routes/syncRoutes.ts`, `useRealtimeSync.ts`).
- [x] **Implementar rate limiting distribuido en auth y `crypto.scrypt` asíncrono** (`server/security.ts`, `server/auth.ts`, `server/routes/usersRoutes.ts`, `neon/schema.sql`).
- [x] **Corregir cierre de sesión multi-pestaña** (`authProvider.ts`), **pérdida de contenido en `RichEmailEditor`** y **reversión/inmutabilidad del Kanban** (`DealListContent.tsx` + `POST /api/rpc/reorder-deals`).
- [x] **Paridad móvil y RBAC UI:** Montado `<PeriodProvider>` y `useRealtimeSync()` en `MobileLayout.tsx`; corregido `viewport-fit=cover`, `theme-color` claro/oscuro (`index.html`) y `calc()`/safe-area en `MobileNavigation.tsx`; añadido `<CanAccess ... accessDenied>` en `SettingsPage.tsx` y `PeriodsPage.tsx`.

### Prioridad 3 — Media (implementado en código; pendiente verificación manual)
- [x] **Transacciones y Web-to-Lead:** `BEGIN`/`COMMIT` en `auth.ts`, `usersRoutes.ts`, `deletionRequestsRoutes.ts`, `periodsRoutes.ts` y `publicLeadRoutes.ts`; `deals.period` desde `cohorte` validada; payload validado con `zod` y validación de `programaPosgrado` en `PublicLeadFormPage.tsx`.
- [x] **Rendimiento BD y timeouts externos:** Índices `BE-15` añadidos en `neon/schema.sql` (pendiente `npm run db:migrate`), agregaciones de `GET /api/reports/summary` (`totals`, `byStage`, `bySales` y `customMetrics`) movidas a SQL (`server/routes/reportsRoutes.ts` + `server/reportsRoutes.test.ts`), N+1 vectorizado en `periodGuard.ts`/`storage.ts`, `AbortSignal.timeout` en `fetch` externos y Pusher no bloqueante en `audit.ts`.
- [x] **Sanitización y privacidad:** Mensajes genéricos en `500`/`502`, sanitización HTML en servidor (`sanitizeServerEmailHtml` en `POST /api/email/send` y `/api/email-templates`), protección CSV Formula Injection (`safeExcelText`) y logs de OTP/reset deshabilitados en producción.
- [x] **Capa cliente, estados de error y estabilidad:** `neonQueuedFetch` aplicado en componentes modificados, eliminado fallback `"2026-2"` en `PeriodContext`, verificación `res.ok` en `ContactWhatsAppDialog`, estados de error con `Reintentar` en checklist/periodos/reportes, `period` persistido en vistas guardadas, `AbortController` en `ContactCalBookingDialog`, `JSON.parse` con TTL en `authProvider.ts`, RPC transaccional de reordenamiento de negocios, `updateConfiguration` inmutable con procesamiento de logos (`dataProvider.ts`), estabilización de `QueryClient` y providers en `CRM.tsx`, y confirmaciones antes de borrados destructivos (periodos, vistas guardadas, variables y plantillas de correo).
- [x] **Pulido UI, móvil nativo y edge cases:** Ajustados `button.tsx`, `sheet.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `select.tsx`, `tooltip.tsx`, `progress.tsx`, `switch.tsx`, `tabs.tsx`, `drawer.tsx`, `DealCard.tsx`, `ContactChecklistPanel.tsx` (barra `scaleX`, sin `transition-all`, `rounded-xl`/`rounded-md`, `overscroll-contain` y `motion-reduce`), `prefers-reduced-motion`, `-webkit-tap-highlight-color: transparent`, `@media (pointer: coarse)` `16px` y `overflow-x-auto` en Kanban/`Header`.

### Prioridad 4 — Baja (implementado en código; pendiente verificación manual)
- [x] **Endurecimiento menor y limpieza de backend:** `try/catch` en `parseCookies` y `parseJsonBody`, sin enumeración `409` en `/register/request-code`, `"periods"`/`"saved_views"` en `VALID_AUDIT_ENTITIES`, auditoría en `updateMany`, limpieza segura de adjuntos R2 en lote en `deleteMany` (`server/routes/dataRoutes.ts`), retirado `/api/auth/signup`, `.env.example` actualizado, sin `CAL_USERNAME` personal y `faker` movido a `devDependencies` (`package.json`).
- [x] **Accesibilidad, tipografía numérica y bundle FE:** Corregidos landmarks/`<h1>` duplicados (`Header.tsx`, `SignupPage.tsx`), `htmlFor`/`aria-label` en `PeriodsPage`/`RichEmailEditor`/`ConsolidatedReportsPage`/`EmailTemplatesManager`, `tabular-nums` en checklist y `Intl.NumberFormat("es-CO")` en KPIs de reportes, `min-h-dvh` en `LoginPage`/`SignupPage`/`PublicLeadFormPage`, eliminado `@fontsource-variable/inter` redundante en `src/index.css`, `sourcemap: "hidden"`, backoff exponencial en `useRealtimeSync.ts` y validaciones cliente en `SetPasswordPage`/`ForgotPasswordPage`.

## Fase 2.6 — Integración Incremental de Drizzle ORM (Planificado)

Migración por olas bajo patrón *Strangler Fig* detallada en [docs/SDD.md](./SDD.md) (§10), manteniendo `queryBuilder.ts` / `dataRoutes.ts`, `GET /api/init-state` y `server/integrations.ts` en `getDb()`.

- [x] **Ola 0 — Prerrequisito de seguridad (código):** Cerrados `BE-01` (`/api/data/sales`) y `BE-03` (backdoor admin / auto-registro abierto). *Salida pendiente:* verificación manual (`tsc --noEmit -p tsconfig.node.json` y `npm run test:server`).
- [ ] **Ola 1 — Fundación, baseline y primer delta (`BE-02`, `BE-15`):** Instalar `drizzle-orm`, `drizzle-kit` y `pg` (`devDependency`); fijar `"engines": { "node": ">=22.0.0" }`; crear `drizzle.config.ts`, `server/db/schema/*` (`citext`, 6 `fts` generadas, `jsonb[]`, `IDENTITY`, `CHECK`) y `getDrizzle()` acoplado a `resetDbPool()` + `pool.on("error")`; generar cadena `0000..0002` + `scripts/db-baseline-existing.mjs` + `0003_indexes_and_auth_tables.sql` (`BE-15`, `register_otps`, `auth_rate_limits`); implementar `BE-02` sobre `register_otps`; retirar `scripts/db-migrate.mjs` y archivar `neon/schema.sql`. *Salida:* `db:migrate` limpio en Neon branch vacía **y** tras baseline en clon de prod, `drizzle-kit check`, `tsc --noEmit -p tsconfig.node.json` y smoke test de `bigint[]` (`OID 1016`) en verde.
- [ ] **Ola 2 — Rutas de dominio y auditoría:** Añadir tests de caracterización/integración (`TEST_DATABASE_URL`) y migrar `periodsRoutes.ts` (transacción `is_default`), `savedViewsRoutes.ts`, `templatesRoutes.ts`, `deletionRequestsRoutes.ts` (transacción `WHERE status = 'pending'`), `checklistRoutes.ts` y `audit.ts` (`DrizzleExecutor`). *Salida:* 0 `db.query(...)` en los módulos de la ola y contratos HTTP verificados.
- [ ] **Ola 3 — Auth, usuarios, R2 y Web-to-Lead:** Migrar `auth.ts`, `usersRoutes.ts` (transacción `auth_users + sales`, `auth_rate_limits` para `BE-07`), `publicLeadRoutes.ts` (transacción + `deals.period`) y `storage.ts` / `storageRoutes.ts` (`pg_advisory_xact_lock` dentro de `db.transaction`, sin I/O R2 dentro del lock). *Salida:* contratos HTTP y transacciones verificados en Neon branch.
- [ ] **Ola 4 — `periodGuard`, reportes, sync y cron:** Migrar `periodGuard.ts` (vectorizado con `inArray` eliminando N+1 de `BE-16` y conservando `buildPeriodVisibilityCondition` SQL para `dataRoutes.ts`), `reportsRoutes.ts` (agregaciones SQL tipadas con `COUNT(*)::int`), `cronRoutes.ts` y `syncRoutes.ts`. *Salida:* 0 regresiones de rendimiento/contratos y suite completa en verde.

## Fase 3 — Consolidación por Periodo y Contenidos (En curso)
- [x] Sincronizar el **Periodo global** en `Dashboard`, `DealsChart` y `ConsolidatedReportsPage` (persistido también en vistas guardadas). *Pendiente:* verificación manual.
- [ ] Redactar, aprobar y cargar las **plantillas oficiales de correo** por cada etapa del embudo.

## Fase 4 — Automatización, Telemetría y Canales Externos (Por definir)
- [ ] **Telemetría de comunicaciones:** Seguimiento de mensajes de WhatsApp y envío de correos personalizados a múltiples destinatarios.
- [ ] **Formularios dinámicos (OpnForm):** Integración para aspirantes en etapa *Inscrito*.
- [ ] **Asistente / Chatbot:** Evaluación de modelos *open source* vía Ollama Cloud para apoyo a gestores o aspirantes.
