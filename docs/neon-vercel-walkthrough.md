# Walkthrough: Adaptación de Atomic CRM (`crm-edu`) a Neon + Vercel

La arquitectura de `crm-edu` quedó migrada de Supabase + Docker a **Neon (PostgreSQL Serverless)** + **Vercel (Frontend Vite + 1 Serverless Function unificada)**, lista para desarrollo local en Windows (`npm run dev`) y despliegue en Vercel.

## Cambios realizados

### 1. Base de datos PostgreSQL para Neon
- [`neon/schema.sql`](../neon/schema.sql): Esquema idempotente en PostgreSQL puro compatible con Neon (`citext`, `unaccent`, `pgcrypto`), incluyendo tabla `auth_users`, todas las tablas del CRM, vistas (`companies_summary`, `contacts_summary`, `activity_log`, `init_state`), triggers puros, `merge_contacts()` y búsqueda global `global_search()` con índices GIN.
- [`scripts/db-migrate.mjs`](../scripts/db-migrate.mjs): Migrador ejecutable con `npm run db:migrate` vía `@neondatabase/serverless` (sin Docker ni `psql`).

### 2. API Serverless unificada (`/api/*`)
- [`server/db.ts`](../server/db.ts): Conexión `Pool` a Neon con parseo automático de `bigint` y `bigint[]` a números JS para mantener compatibilidad total con `ra-core`.
- [`server/queryBuilder.ts`](../server/queryBuilder.ts): Constructor SQL 100% parametrizado con lista blanca de tablas/columnas y soporte para todos los operadores de filtro de Atomic CRM (`@eq`, `@neq`, `@lt`, `@lte`, `@gt`, `@gte`, `@ilike`, `@is`, `@not.is`, `@in`, `@cs`, `@ov`, `@or`) + ordenamiento `NULLS LAST`.
- [`server/auth.ts`](../server/auth.ts): Autenticación con `crypto.scrypt` y cookies `HttpOnly` (`crm_edu_session`) firmadas con `jose`, registro del primer administrador (`/api/auth/signup`), recuperación de contraseña y flujo OIDC nativo para **Microsoft Entra ID (`@cuc.edu.co`)**.
- [`server/router.ts`](../server/router.ts) y [`api/index.ts`](../api/index.ts): Punto de entrada único para Vercel (ocupa **1 sola función** dentro del límite de 12 del plan Hobby) que atiende `/api/auth/*`, `/api/data/*`, `/api/rpc/*`, `/api/users/*` y `/api/upload` (Vercel Blob con respaldo Base64 Data URI).
- [`scripts/viteApiPlugin.ts`](../scripts/viteApiPlugin.ts): Middleware de Vite que monta la misma API localmente en `npm run dev`.

### 3. Proveedor Frontend, UI y configuración del repositorio
- [`src/components/atomic-crm/providers/neon/dataProvider.ts`](../src/components/atomic-crm/providers/neon/dataProvider.ts), [`authProvider.ts`](../src/components/atomic-crm/providers/neon/authProvider.ts) e [`index.ts`](../src/components/atomic-crm/providers/neon/index.ts): Implementación completa de `CrmDataProvider` y `AuthProvider` contra `/api/*`.
- [`src/components/atomic-crm/root/CRM.tsx`](../src/components/atomic-crm/root/CRM.tsx) y [`src/components/atomic-crm/providers/types.ts`](../src/components/atomic-crm/providers/types.ts): Proveedor por defecto cambiado a `neon`.
- [`LoginPage.tsx`](../src/components/atomic-crm/login/LoginPage.tsx), [`SignupPage.tsx`](../src/components/atomic-crm/login/SignupPage.tsx), [`forgot-password-page.tsx`](../src/components/supabase/forgot-password-page.tsx) y [`set-password-page.tsx`](../src/components/supabase/set-password-page.tsx): Botón opcional de **Microsoft Entra ID** y recuperación de contraseña conectada a `/api/auth/*`.
- [`vercel.json`](../vercel.json) y [`.env.example`](../.env.example): *Rewrites* de `/api/(.*)` -> `/api/index` + fallback SPA y plantilla de variables de entorno.

## Validación ejecutada

| Verificación | Comando | Resultado |
| --- | --- | --- |
| Pruebas unitarias (`server` + `scripts`) | `npx vitest run --project server --project scripts` | **9/9 pasaron** (`queryBuilder.test.ts`: 5, `renderRuntimeConfig.test.ts`: 4) |
| Chequeo de tipos | `npm run typecheck` | **Pasó (0 errores)** |
| Compilación de producción | `npm run build` | **Pasó (4.94s, `dist/` generado)** |

## Próximos pasos para desplegar
1. Copia [`.env.example`](../.env.example) a `.env`, pega tu `DATABASE_URL` de Neon y genera un `AUTH_SECRET`.
2. Aplica el esquema en Neon con:
   ```powershell
   npm run db:migrate
   ```
3. Prueba en local sin Docker con `npm run dev`, o sube el repo a GitHub y configura las variables en Vercel (`DATABASE_URL`, `AUTH_SECRET` y opcionalmente `BLOB_READ_WRITE_TOKEN` y las de Microsoft `@cuc.edu.co`).
