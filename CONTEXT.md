# Contexto Vivo — `crm-edu`

Bitácora operativa para retomar el trabajo rápidamente: estado actual, dónde quedamos, bloqueos y próximo paso.

**Última actualización:** 2026-12-30  
**Rama activa:** `dev` (12 commits adelante de `origin/dev` + cambios locales sin commitear)  
**Producción:** `https://crm-edu-maest-doct.vercel.app/`

---

## Dónde quedamos

- **Fase 2.5 completada en código (2026-12-30 — pendiente verificación manual):** Se aplicaron todos los hallazgos **Críticos**, **Altos**, **Medios** y **Bajos** de la Fase 2.5 (ver detalle en [docs/SDD.md](./docs/SDD.md) §9 y [docs/ROADMAP.md](./docs/ROADMAP.md)), incluyendo en esta última iteración: agregaciones SQL en `GET /api/reports/summary` (`totals`, `byStage`, `bySales` y `customMetrics`), limpieza segura de adjuntos R2 en lote en `deleteMany`, `faker` movido a `devDependencies`, `updateConfiguration` inmutable con procesamiento de logos, estabilización de `QueryClient`/providers en `CRM.tsx`, confirmaciones en borrados de vistas guardadas/variables/plantillas, validaciones cliente en `SetPasswordPage`/`ForgotPasswordPage`, y pulido de primitivos en `src/components/ui/` (`dialog`, `dropdown-menu`, `popover`, `select`, `tooltip`, `progress`, `switch`, `tabs`, `drawer`).
- **Pruebas añadidas/actualizadas (sin ejecutar):** `server/security.test.ts` (nuevo), `server/authProvider.test.ts` (sesión multi-pestaña) y `server/reportsRoutes.test.ts` (agregaciones SQL en `reports/summary`).
- **Reglas de agente (`AGENTS.md`):** Copiado desde `bektrack` (sin bloque de Next.js) y actualizado para exigir comandos de verificación concatenados en una sola línea con `&&`. Sigue ignorado por `.gitignore`.
- **Plan de integración de Drizzle ORM (2026-12-30):** Plan incremental (*Strangler Fig* en 4 olas sobre el `Pool` existente de Neon) incorporado en [docs/SDD.md](./docs/SDD.md) (§10) y [docs/ROADMAP.md](./docs/ROADMAP.md) (Fase 2.6).
- **Tablas y matrices estilo Excel (2026-12-30):** Motor de ordenamiento múltiple (`src/lib/tableSort.ts`), exportación segura (`src/lib/safeExcelText.ts`) y autofiltros por columna (`ExcelColumnFilter.tsx`) en `ContactListContent` y `ConsolidatedReportsPage`.
- **Infraestructura:** 1 sola Serverless Function en Vercel (`api/index.ts` → `server/router.ts`), Neon PostgreSQL *pooled* y Cloudflare R2 con límite estricto de 9 GB.

## Bloqueos / Pendientes por definir

- **Verificación manual y migración pendientes (a ejecutar por el usuario):**
  1. Ejecutar `npm run db:migrate` en Neon para crear `public.register_otps`, `public.auth_rate_limits` e índices `BE-15` (y configurar `APP_BASE_URL` y `DIRECT_DATABASE_URL` en Vercel).
  2. Correr `npx tsc --noEmit -p tsconfig.node.json && npm run typecheck && npm run test:server && npm run lint && npm run build`.
- **Pendiente de fase siguiente (acordado para sesión dedicada):** Migración incremental a Drizzle ORM (Fase 2.6, Olas 1–4) una vez verificada la Fase 2.5.
- **Definición funcional pendiente** (no bloquean la operación actual):
  1. Redacción y aprobación final de las plantillas de correo por etapa.
  2. Alcance de telemetría para WhatsApp y envío de correos personalizados a múltiples destinatarios.
  3. Integración de chatbot con modelos *open source* de Ollama Cloud.
  4. Formularios dinámicos con OpnForm para aspirantes en etapa *Inscrito*.

## Próximo paso

1. Ejecutar la verificación manual y la migración SQL en Neon (`npm run db:migrate`, `tsc`, `typecheck`, `test:server`, `lint`, `build`).
2. Configurar `APP_BASE_URL` (y `DIRECT_DATABASE_URL` si se avanza con Drizzle ORM) en Vercel.
3. Continuar con la Fase 2.6 (Drizzle ORM — Ola 1) o la redacción oficial de plantillas de correo por etapa (Fase 3).
