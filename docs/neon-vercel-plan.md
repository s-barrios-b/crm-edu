# Plan de Adaptación: Atomic CRM (`crm-edu`) en Neon + Vercel

## Objetivo

Reemplazar por completo la dependencia de **Supabase + Docker** en `crm-edu` por una arquitectura 100% *serverless* lista para desplegar en **Vercel** y conectada a **Neon (PostgreSQL Serverless)**:

1. **Sin Docker en Windows:** `npm run dev` levanta tanto el frontend en Vite como la API local conectada a Neon mediante un plugin de desarrollo ligero.
2. **Esquema PostgreSQL nativo en Neon:** Se conserva el 100% de las tablas del CRM, vistas (`companies_summary`, `contacts_summary`, `activity_log`, `init_state`), fusión de contactos (`merge_contacts`) y búsqueda global con `tsvector` + `unaccent` (`global_search`).
3. **1 sola Serverless Function en Vercel (`api/index.ts`):** Todo el backend (`/api/auth/*`, `/api/data/*`, `/api/rpc/*`, `/api/users/*`, `/api/upload`) se enruta en un único punto de entrada para evitar el límite de 12 funciones del plan gratuito (*Hobby*) de Vercel y minimizar *cold starts* con `@neondatabase/serverless`.
4. **Autenticación integrada + Microsoft `@cuc.edu.co`:** Sesiones seguras vía cookies `HttpOnly` firmadas con `jose`, registro inicial del primer administrador, gestión de usuarios (`sales`) y soporte nativo OIDC para **Microsoft Entra ID (`@cuc.edu.co`)**.

```mermaid
flowchart LR
    Browser["React SPA (Vite + ra-core)"]
    VercelAPI["Vercel Function (/api/index.ts)"]
    NeonDB[("Neon PostgreSQL Serverless")]
    Entra["Microsoft Entra ID (@cuc.edu.co)"]
    Blob["Vercel Blob / Data URI Fallback"]

    Browser -- "fetch (/api/data, /api/rpc, /api/auth)" --> VercelAPI
    VercelAPI -- "@neondatabase/serverless (HTTP/WS)" --> NeonDB
    VercelAPI -- "OAuth2 / OIDC" --> Entra
    VercelAPI -- "Subida de adjuntos/logos" --> Blob
```

---

## Decisiones de Arquitectura

- **Eliminación del acoplamiento con Supabase (`auth.users`, `pg_net` y PostgREST):**
  - Los *triggers* SQL que hacían peticiones HTTP desde PostgreSQL (`extensions.http_get` para *favicons*/Gravatar y `pg_net` para borrar adjuntos) no existen en Neon. Esa lógica ya existe en TypeScript dentro del repositorio (`getCompanyAvatar.ts` y `getContactAvatar.ts`) y se ejecuta en la capa de aplicación/API.
  - La tabla `public.sales` referencia `public.auth_users` dentro de la misma base de datos de Neon en lugar de `auth.users` de Supabase.
- **Autenticación:** Email + Contraseña activo desde el primer despliegue y botón **Iniciar sesión con Microsoft** listo para activarse al definir `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` y `VITE_MICROSOFT_SSO_ENABLED=true`.
- **Almacenamiento de adjuntos y logos:** Soporte nativo para **Vercel Blob** (`@vercel/blob`) cuando existe `BLOB_READ_WRITE_TOKEN`, con respaldo automático en Base64 Data URI.

---

## Componentes Implementados

### 1. Base de Datos PostgreSQL en Neon (`neon/`)
- `neon/schema.sql`: Extensiones `citext`, `unaccent`, `pgcrypto`, tabla `auth_users`, tablas de dominio, vistas, triggers puros, `merge_contacts()` y `global_search()`.
- `scripts/db-migrate.mjs`: Script Node (`npm run db:migrate`) que aplica `neon/schema.sql` usando `@neondatabase/serverless`.

### 2. Backend Serverless Unificado (`api/` y `server/`)
- `server/db.ts`: Cliente `Pool` de `@neondatabase/serverless` con parseo de `bigint`/`bigint[]` a números JS.
- `server/auth.ts`: Hashing con `crypto.scrypt`, cookies `HttpOnly` (`crm_edu_session`) firmadas con `jose` y flujo OIDC de Microsoft Entra ID.
- `server/queryBuilder.ts`: Constructor SQL parametrizado con lista blanca de recursos/columnas y soporte para todos los operadores de filtro (`@eq`, `@neq`, `@lt`, `@lte`, `@gt`, `@gte`, `@ilike`, `@is`, `@not.is`, `@in`, `@cs`, `@ov`, `@or`).
- `server/router.ts` y `api/index.ts`: Enrutador Web Standard unificado para Vercel.
- `scripts/viteApiPlugin.ts`: Middleware de Vite (`crm-edu-local-api`) para desarrollo local sin Docker.

### 3. Proveedor Frontend Neon (`src/components/atomic-crm/providers/neon/`)
- `dataProvider.ts`, `authProvider.ts`, `index.ts`: Implementación completa de `CrmDataProvider` y `AuthProvider` contra `/api/*`.

### 4. UI y Despliegue en Vercel
- `CRM.tsx`, `types.ts`, `config.ts`, `renderRuntimeConfig.ts`, `LoginPage.tsx`, `SignupPage.tsx`, `forgot-password-page.tsx`, `set-password-page.tsx`, `ProfilePage.tsx`, `SettingsPageMobile.tsx`.
- `vercel.json` (rewrites `/api/(.*)` -> `/api/index` y fallback SPA) y `.env.example`.
