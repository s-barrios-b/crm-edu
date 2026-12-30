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

Plan priorizado derivado de la auditoría integral (Backend, Frontend, FE↔BE y diseño UI/móvil):

### Prioridad 1 — Crítica
- [ ] **Cerrar escalación de privilegios en `/api/data/sales`:** Retirar `"sales"` de `WRITABLE_RESOURCES` (`server/queryBuilder.ts:177`) o restringir estrictamente a administradores prohibiendo `administrator`, `disabled` y `user_id` (`server/routes/dataRoutes.ts:452-662`).
- [ ] **Reemplazar validación OTP basada en JWT:** Persistir OTP en Postgres con HMAC-SHA256 + sal aleatoria, expiración ≤10 min y máx. 5 intentos; eliminar `codeHash` del JWT (`server/auth.ts:272-286, 348-373`).
- [ ] **Eliminar backdoor de administrador y cerrar auto-registro abierto:** Retirar el correo fijo en `server/auth.ts:386-389` y exigir `ALLOWED_EMAIL_DOMAIN` + aprobación administrativa o invitaciones cerradas.

### Prioridad 2 — Alta
- [ ] **Cerrar IDOR en `DELETE /api/storage/*`:** Exigir rol administrador o propiedad sin referencias activas en BD (`server/routes/storageRoutes.ts:79-93`).
- [ ] **Corregir Host Header Injection, CSRF y headers HTTP:** Usar `APP_BASE_URL` canónico (`server/auth.ts:144-152`, `server/routes/usersRoutes.ts:231-238`), validar `Origin`/`Sec-Fetch-Site` en `server/router.ts` y configurar headers de seguridad en `vercel.json`.
- [ ] **Extender `PeriodGuard` a todas las lecturas de backend:** Aplicar visibilidad por periodo en `list` de `contacts`, `contact_notes`, `deal_notes`, `tasks` y `activity_log`, además de `getOne`, `getMany`, `global-search`, `reports/summary`, `checklist`, `audit` y `sync/events`.
- [ ] **Migrar Pusher a canal privado autenticado (`private-crm-edu`):** Crear `POST /api/pusher/auth` validando sesión `HttpOnly` (`server/audit.ts:54`, `server/pusher.ts:20-58`, `useRealtimeSync.ts:154-162`).
- [ ] **Implementar rate limiting distribuido en auth y `crypto.scrypt` asíncrono** (`server/auth.ts:42-54, 415-509`).
- [ ] **Corregir cierre de sesión multi-pestaña** (`authProvider.ts:58-77`), **pérdida de contenido en `RichEmailEditor`** (`RichEmailEditor.tsx:57-65, 448-458`) y **reversión/inmutabilidad del Kanban** (`DealListContent.tsx:74-96, 118-137`).
- [ ] **Paridad móvil y RBAC UI:** Montar `<PeriodProvider>` y `useRealtimeSync()` en `MobileLayout.tsx:12-27`; corregir `viewport-fit=cover`, `theme-color` claro/oscuro (`index.html:5-9`) y el `calc()` inválido/safe-area en `MobileNavigation.tsx:46-65`; añadir `<CanAccess ... accessDenied>` en `SettingsPage.tsx` y `PeriodsPage.tsx`.

### Prioridad 3 — Media
- [ ] **Transacciones y Web-to-Lead:** Envolver operaciones compuestas en `BEGIN`/`COMMIT` (`auth_users+sales`, `deletion_requests`, `periods.is_default`, `/api/public/leads`); asignar `deals.period` desde `cohorte` validada (`publicLeadRoutes.ts:365-378`); validar payload con `zod` y validar `programaPosgrado` en `PublicLeadFormPage.tsx`.
- [ ] **Rendimiento BD y timeouts externos:** Añadir índice GIN en `deals(contact_ids)` e índices B-tree (`sales_id`, `stage`, `reset_token_hash`), mover agregaciones de `reports/summary` a SQL, vectorizar N+1 en `periodGuard.ts`/`storage.ts` y añadir `AbortSignal.timeout` en todos los `fetch` externos (desacoplando Pusher en `audit.ts:54`).
- [ ] **Sanitización y privacidad:** Mensajes genéricos en `500`/`502`, sanitización HTML en servidor (`POST /api/email/send`, `/api/email-templates`), protección CSV Formula Injection (`ConsolidatedReportsPage.tsx:89-95`) y deshabilitar logs de OTP/reset en producción.
- [ ] **Capa cliente, estados de error y estabilidad:** Enrutar llamadas personalizadas por `neonQueuedFetch`, eliminar fallback `"2026-2"` en `PeriodContext`, verificar `res.ok` en `ContactWhatsAppDialog`, mostrar estados de error con `Reintentar` en `useQuery`, añadir `onError` en `toggleMutation`, persistir `period` en vistas guardadas, `AbortController` en `ContactCalBookingDialog`, estabilizar providers/`QueryClient` en `CRM.tsx`, proteger `JSON.parse` con TTL en `authProvider.ts`, corregir `updateConfiguration`, añadir endpoint RPC transaccional de reordenamiento de negocios y confirmaciones + ARIA en borrados/`RichEmailEditor`.
- [ ] **Pulido UI, móvil nativo y edge cases (`soft-institutional-ui`, `mobile-native`, `emil-design-eng`, `break-ui`):** Alinear primitivos base en `src/components/ui/` (`rounded-xl`, `rounded-lg`, `focus-visible:ring-2 focus-visible:ring-ring/30`); eliminar `transition-all` en `button.tsx`, `DealCard.tsx` y `ContactChecklistPanel.tsx` (usar `scaleX` y `ease-out`); agregar soporte `prefers-reduced-motion`; añadir `-webkit-tap-highlight-color: transparent`, `@media (pointer: coarse)` para inputs de `16px` y `overscroll-contain` en `SheetContent`; corregir desbordamiento/truncado (`min-w-0`, `shrink-0`, `title`, `overflow-x-auto`) en Kanban, lista de contactos y `Header`.

### Prioridad 4 — Baja
- [ ] **Endurecimiento menor y limpieza de backend:** `try/catch` en `parseCookies` y `parseJsonBody`, evitar enumeración `409` en `/register/request-code`, añadir `"periods"`/`"saved_views"` a `VALID_AUDIT_ENTITIES`, auditoría/hitos en `updateMany`, limpieza segura R2 en lote (`applicant_checklist`), retirar `/api/auth/signup`, mover `faker` a `devDependencies`, documentar `.env.example` y quitar `CAL_USERNAME` personal.
- [ ] **Accesibilidad, tipografía numérica y bundle FE:** Corregir landmarks y `<h1>` duplicados (`Header.tsx`, `SignupPage.tsx`), vincular `htmlFor`/`aria-label`, validaciones cliente en `SetPasswordPage`/`ForgotPasswordPage`, añadir `tabular-nums` + `Intl.NumberFormat("es-CO")` en KPIs/tablas, cambiar `min-h-screen` a `min-h-dvh` en `LoginPage.tsx:125`, eliminar `@fontsource-variable/inter` redundante, ajustar `sourcemap: "hidden"` y backoff exponencial en `useRealtimeSync.ts`.

## Fase 2.6 — Integración Incremental de Drizzle ORM (Planificado)

Migración por olas bajo patrón *Strangler Fig* detallada en [docs/SDD.md](./SDD.md) (§10), manteniendo `queryBuilder.ts` / `dataRoutes.ts`, `GET /api/init-state` y `server/integrations.ts` en `getDb()`.

- [ ] **Ola 0 — Prerrequisito de seguridad:** Cerrar `BE-01` (`/api/data/sales`) y `BE-03` (backdoor admin / auto-registro abierto) con tests en `server/*.test.ts`. *Salida:* `tsc --noEmit -p tsconfig.node.json` y `npm run test:server` en verde.
- [ ] **Ola 1 — Fundación, baseline y primer delta (`BE-02`, `BE-15`):** Instalar `drizzle-orm`, `drizzle-kit` y `pg` (`devDependency`); fijar `"engines": { "node": ">=22.0.0" }`; crear `drizzle.config.ts`, `server/db/schema/*` (`citext`, 6 `fts` generadas, `jsonb[]`, `IDENTITY`, `CHECK`) y `getDrizzle()` acoplado a `resetDbPool()` + `pool.on("error")`; generar cadena `0000..0002` + `scripts/db-baseline-existing.mjs` + `0003_indexes_and_auth_tables.sql` (`BE-15`, `register_otps`, `auth_rate_limits`); implementar `BE-02` sobre `register_otps`; retirar `scripts/db-migrate.mjs` y archivar `neon/schema.sql`. *Salida:* `db:migrate` limpio en Neon branch vacía **y** tras baseline en clon de prod, `drizzle-kit check`, `tsc --noEmit -p tsconfig.node.json` y smoke test de `bigint[]` (`OID 1016`) en verde.
- [ ] **Ola 2 — Rutas de dominio y auditoría:** Añadir tests de caracterización/integración (`TEST_DATABASE_URL`) y migrar `periodsRoutes.ts` (transacción `is_default`), `savedViewsRoutes.ts`, `templatesRoutes.ts`, `deletionRequestsRoutes.ts` (transacción `WHERE status = 'pending'`), `checklistRoutes.ts` y `audit.ts` (`DrizzleExecutor`). *Salida:* 0 `db.query(...)` en los módulos de la ola y contratos HTTP verificados.
- [ ] **Ola 3 — Auth, usuarios, R2 y Web-to-Lead:** Migrar `auth.ts`, `usersRoutes.ts` (transacción `auth_users + sales`, `auth_rate_limits` para `BE-07`), `publicLeadRoutes.ts` (transacción + `deals.period`) y `storage.ts` / `storageRoutes.ts` (`pg_advisory_xact_lock` dentro de `db.transaction`, sin I/O R2 dentro del lock). *Salida:* contratos HTTP y transacciones verificados en Neon branch.
- [ ] **Ola 4 — `periodGuard`, reportes, sync y cron:** Migrar `periodGuard.ts` (vectorizado con `inArray` eliminando N+1 de `BE-16` y conservando `buildPeriodVisibilityCondition` SQL para `dataRoutes.ts`), `reportsRoutes.ts` (agregaciones SQL tipadas con `COUNT(*)::int`), `cronRoutes.ts` y `syncRoutes.ts`. *Salida:* 0 regresiones de rendimiento/contratos y suite completa en verde.

## Fase 3 — Consolidación por Periodo y Contenidos (En curso)
- [ ] Sincronizar el **Periodo global** en Dashboard y Reportes para que cada cohorte muestre sus propias métricas de forma aislada.
- [ ] Redactar, aprobar y cargar las **plantillas oficiales de correo** por cada etapa del embudo.

## Fase 4 — Automatización, Telemetría y Canales Externos (Por definir)
- [ ] **Telemetría de comunicaciones:** Seguimiento de mensajes de WhatsApp y envío de correos personalizados a múltiples destinatarios.
- [ ] **Formularios dinámicos (OpnForm):** Integración para aspirantes en etapa *Inscrito*.
- [ ] **Asistente / Chatbot:** Evaluación de modelos *open source* vía Ollama Cloud para apoyo a gestores o aspirantes.
