# Contexto Vivo — `crm-edu`

Bitácora operativa para retomar el trabajo rápidamente: estado actual, dónde quedamos, bloqueos y próximo paso.

**Última actualización:** 2026-12-30  
**Rama activa:** `main` (`8fddff8a`)  
**Producción:** `https://crm-edu-maest-doct.vercel.app/`

---

## Dónde quedamos

- **Plan de integración de Drizzle ORM (2026-12-30):** Se diseñó y revisó con `/egm-review-loop` un plan incremental (*Strangler Fig* en 4 olas sobre el `Pool` existente de Neon) incorporado en [docs/SDD.md](./docs/SDD.md) (§10) y [docs/ROADMAP.md](./docs/ROADMAP.md) (Fase 2.6).
- **Tablas y matrices estilo Excel (2026-12-30):** Se portaron desde `bektrack` el motor de ordenamiento múltiple (`src/lib/tableSort.ts`), exportación segura (`src/lib/safeExcelText.ts`) y autofiltros por columna (`ExcelColumnFilter.tsx`) en `ContactListContent` y `ConsolidatedReportsPage`.
- **Auditoría técnica integral (2026-12-30):** Se completó una revisión estática de Frontend, Backend, integración FE↔BE y diseño UI (`soft-institutional-ui`, `mobile-native`, `emil-design-eng`, `impeccable`, `break-ui`). Los hallazgos y el plan priorizado fueron incorporados en [docs/ROADMAP.md](./docs/ROADMAP.md) y [docs/SDD.md](./docs/SDD.md).
- **UI institucional suave (`a46afe9b`, `8fddff8a`):** Se reemplazaron los `<select>` nativos por componentes de selección suaves en correos (`ContactEmailDialog`), embudo (`ContactPipelineSection`), WhatsApp (`ContactWhatsAppDialog`), encabezado (`Header`), formulario público (`PublicLeadFormPage`), reportes consolidados (`ConsolidatedReportsPage`) y plantillas de correo (`EmailTemplatesManager`).
- **Protección de periodos cerrados (`bedbb6b9`):** Se implementó `server/periodGuard.ts` para bloquear escrituras en periodos cerrados desde el backend y habilitar modo solo lectura en el frontend para gestores.
- **Sugerencias de tareas por etapa (`bedbb6b9`):** `src/components/atomic-crm/tasks/nextStepSuggestions.ts` sugiere la próxima acción según la etapa del contacto (ej. *"Realizar Contacto"*).
- **Tiempo real y página de Changelog (`686f8b6f`, `8a39acb3`):** Pusher Channels (`mt1`) con `BroadcastChannel`, gestión de periodos (`/periods`) y `ChangelogPage.tsx` que renderiza `CHANGELOG.md`.
- **Infraestructura:** 1 sola Serverless Function en Vercel (`api/index.ts` → `server/router.ts`), Neon PostgreSQL *pooled* y Cloudflare R2 con límite estricto de 9 GB.

## Bloqueos / Pendientes por definir

- **Hallazgos críticos de seguridad (Prioridad 1 — bloqueantes para exposición pública):**
  1. Escalación a administrador vía `POST/PATCH /api/data/sales` (`server/queryBuilder.ts:177`, `server/routes/dataRoutes.ts:452-662`).
  2. Bypass offline de verificación OTP por exposición de `codeHash` SHA-256 sin sal en el JWT (`server/auth.ts:272-286`).
  3. Correo de administrador fijo en código y auto-registro público sin validación de `ALLOWED_EMAIL_DOMAIN` (`server/auth.ts:386-389`).
- **Riesgos altos de seguridad y UX identificados:** IDOR de visibilidad por periodo en lecturas (`getOne`/`getMany`/`list`/`global-search`/`reports`/`checklist`/`audit`/`sync`), borrado arbitrario en R2 (`DELETE /api/storage/*`), Host Header Injection, ausencia de rate limiting y CSRF/headers HTTP, canal Pusher `crm-edu` público, cierre de sesión global al abrir nueva pestaña (`authProvider.ts:58-77`), pérdida de contenido en `RichEmailEditor`, `MobileLayout` sin `PeriodProvider`/`useRealtimeSync`, `calc()` inválido y safe-area roto en `MobileNavigation.tsx:46-65`, Kanban sin reversión y `<CanAccess>` incompleto en `SettingsPage`/`PeriodsPage`.
- **Definición funcional pendiente** (no bloquean la operación actual):
  1. Redacción y aprobación final de las plantillas de correo por etapa.
  2. Alcance de telemetría para WhatsApp y envío de correos personalizados a múltiples destinatarios.
  3. Integración de chatbot con modelos *open source* de Ollama Cloud.
  4. Formularios dinámicos con OpnForm para aspirantes en etapa *Inscrito*.

## Próximo paso

1. Ejecutar las correcciones **Críticas** de seguridad (Fase 2.5 en [docs/ROADMAP.md](./docs/ROADMAP.md)): cerrar escritura en `/api/data/sales`, mover validación OTP al servidor y eliminar backdoor/auto-registro abierto.
2. Resolver los hallazgos **Altos** de Backend y Frontend (IDOR de periodo/R2, Pusher privado, sesión multi-pestaña, `RichEmailEditor`, `MobileLayout`/`MobileNavigation`, Kanban y `<CanAccess>`).
3. Sincronizar el filtro de **Periodo global** en Dashboard y Reportes y definir el contenido oficial de las plantillas de correo por etapa (Fase 3).
