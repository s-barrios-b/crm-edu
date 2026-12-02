# Software Design Document (SDD) — `crm-edu` (CUC)

**Proyecto:** CRM Institucional (`crm-edu`, basado en Atomic CRM)  
**Institución:** Universidad de la Costa — CUC (`cuc.edu.co`)  
**Entorno de Producción:** https://crm-edu-maest-doct.vercel.app/  
**Modelo de Costos:** \$0 adicional (capa gratuita de Vercel Hobby + Neon PostgreSQL Serverless + Microsoft Entra ID incluido en Microsoft 365 institucional)  
**Estado del documento:** Especificación lista para presentación ante el Departamento de TI

---

## 1. Propósito y Alcance

`crm-edu` es una aplicación web de gestión de relaciones institucionales enfocada en:
- Gestión de contactos y organizaciones/empresas.
- Seguimiento de oportunidades y procesos en tablero Kanban.
- Registro de notas, actividades y tareas por responsable.

> **Alcance respecto a correo electrónico:** Esta aplicación **no** es una plataforma de envío masivo ni email marketing. No solicita permisos de envío o lectura de buzón en Microsoft 365. El correo únicamente se usa como identificador de autenticación (y opcionalmente para enlaces `mailto:` locales o recuperación de contraseña vía Resend si se habilita a futuro).

---

## 2. Arquitectura del Sistema

La arquitectura elimina dependencias de contenedores Docker locales o servidores dedicados, operando 100% *serverless*:

```mermaid
flowchart LR
    Browser["Frontend SPA<br/>(React 19 + Vite + ra-core)"]
    VercelAPI["Vercel Serverless Function<br/>(/api/index.ts -> server/router.ts)"]
    NeonDB[("Neon PostgreSQL Serverless<br/>(Esquema neon/schema.sql)")]
    Entra["Microsoft Entra ID<br/>(Tenant CUC - Single Tenant)"]
    Storage["Almacenamiento Adjuntos<br/>(Base64 Data URI / Vercel Blob opcional)"]

    Browser -- "HTTPS /api/*" --> VercelAPI
    VercelAPI -- "@neondatabase/serverless (TLS)" --> NeonDB
    VercelAPI -- "OIDC / OAuth 2.0 (openid, profile, email)" --> Entra
    VercelAPI -- "Logos y adjuntos" --> Storage
```

### Componentes principales del repositorio
| Capa | Archivos clave | Responsabilidad |
| --- | --- | --- |
| **Base de datos** | `neon/schema.sql`, `scripts/db-migrate.mjs` | Esquema PostgreSQL puro (tablas `auth_users`, `sales`, `companies`, `contacts`, `deals`, `tasks`, notas, vistas agregadas, `merge_contacts()` y búsqueda global `global_search()`). |
| **API Serverless** | `api/index.ts`, `server/router.ts`, `server/db.ts`, `server/queryBuilder.ts` | Punto de entrada único (1 sola función dentro del límite de 12 del plan Hobby de Vercel). Consultas SQL 100% parametrizadas con lista blanca de tablas y columnas. |
| **Autenticación** | `server/auth.ts` | Hashing `crypto.scrypt` + `timingSafeEqual`, sesiones en cookies `HttpOnly`/`SameSite=Lax`/`Secure` firmadas con JWT HS256 (`jose`) y flujo OIDC para Microsoft Entra ID. |
| **Frontend** | `src/components/atomic-crm/providers/neon/*`, `LoginPage.tsx`, `SignupPage.tsx` | Proveedor de datos/autenticación conectado a `/api/*` y vistas de inicio de sesión y registro inicial. |
| **Despliegue** | `vercel.json`, `scripts/renderRuntimeConfig.ts` | Enrutamiento `/api/(.*)` → `/api/index`, fallback SPA y generación de `dist/config.js` en tiempo de build. |

---

## 3. Modelo de Autenticación y Decisiones Consagradas

### 3.1. Métodos de acceso habilitados
Se mantienen **ambos métodos** de inicio de sesión:
1. **Email + Contraseña** (activo desde el primer despliegue y útil como acceso administrativo de respaldo).
2. **Microsoft Entra ID institucional (`@cuc.edu.co`)** mediante protocolo estándar **OpenID Connect (OIDC)**.

### 3.2. Cuenta administradora inicial (Bootstrap)
- **Correo designado para el administrador inicial:** `sebastianbarriosbarrios@gmial.com` *(verificar ortografía del dominio antes de ejecutar el registro si corresponde a `@gmail.com`)*.
- **Comportamiento de seguridad:**
  - Mientras la tabla `public.sales` esté vacía (`count = 0`), la aplicación redirige automáticamente a `/sign-up` para crear la primera cuenta con rol `administrator = true`.
  - Inmediatamente después de crear ese primer usuario, el endpoint `POST /api/auth/signup` queda bloqueado permanentemente (`HTTP 403`), impidiendo registros públicos no autorizados.
  - A partir de ese momento, solo un administrador autenticado puede crear o deshabilitar usuarios desde el módulo de usuarios del CRM.

### 3.3. Política de acceso con Microsoft Entra ID (Opción B — Restringida)
El directorio institucional de la CUC cuenta con ~46,938 usuarios. Por principio de mínimo privilegio, **no se permitirá auto-registro abierto**:
- **Regla consagrada:** Únicamente podrán ingresar con el botón **Iniciar sesión con Microsoft (`@cuc.edu.co`)** los usuarios cuyo correo institucional haya sido **previamente creado/habilitado por un administrador** en la tabla `public.sales` del CRM.
- Si una cuenta `@cuc.edu.co` no registrada intenta autenticarse, o si su cuenta está marcada como `disabled = true`, el sistema rechazará el acceso y mostrará un mensaje claro en la pantalla de login.

### 3.4. Ajustes técnicos especificados (pendientes de implementación tras aprobación)
> *Nota: Esta entrega documenta el diseño sin modificar código fuente. Los dos ajustes siguientes se aplicarán antes de activar el botón de Microsoft en producción:*
1. **Endurecimiento en `server/auth.ts`:**
   - Validar el claim `iss` (*issuer*) del `id_token` contra `https://login.microsoftonline.com/<MICROSOFT_TENANT_ID>/v2.0` cuando el tenant no sea `common`.
   - Incorporar la variable `MICROSOFT_AUTO_PROVISION=false` para aplicar la **Opción B (restringida)**, exigiendo que el correo `@cuc.edu.co` exista previamente en `public.sales` (y no esté deshabilitado) antes de emitir la cookie de sesión.
2. **Manejo visual de errores OAuth en `src/components/atomic-crm/login/LoginPage.tsx`:**
   - Leer el parámetro `?error=` recibido tras la redirección del callback `/api/auth/microsoft/callback`, mostrar la notificación de error en español al usuario y limpiar el parámetro de la URL.

---

## 4. Guía Paso a Paso de Despliegue y Operación

### Paso 1 — Base de datos en Neon PostgreSQL (Completado)
1. Crear un proyecto gratuito en **Neon** y copiar la cadena de conexión **directa** (para migraciones) y la **pooled** (`-pooler`, para Vercel).
2. Crear el archivo local `.env` (ignorado por Git; nunca subir credenciales reales en `.env.example`) con `DATABASE_URL` y `AUTH_SECRET`.
3. Ejecutar la migración inicial desde la raíz del proyecto:
   ```powershell
   npm run db:migrate
   ```

### Paso 2 — Despliegue en Vercel (Completado)
1. Importar el repositorio de GitHub en **Vercel** (plan gratuito *Hobby*).
2. **No agregar integraciones opcionales pagas/gestionadas** (ni Neon Storage ni Supabase Storage en el asistente de Vercel).
3. Configurar en **Vercel → Settings → Environment Variables** las variables obligatorias:
   - `DATABASE_URL`: cadena **pooled** de Neon (la que contiene `-pooler`, sin comillas).
   - `AUTH_SECRET`: cadena aleatoria de mínimo 32 caracteres (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
4. Ejecutar **Deploy** y validar el despliegue en `https://crm-edu-maest-doct.vercel.app/`.

### Paso 3 — Creación del usuario administrador inicial
1. Abrir `https://crm-edu-maest-doct.vercel.app/` en el navegador.
2. En la pantalla inicial de registro (`/sign-up`), crear la cuenta administradora con el correo designado:
   - **Email:** `sebastianbarriosbarrios@gmial.com` *(confirmar si es `@gmail.com` antes de enviar)*
   - **Nombre y Apellido:** datos del administrador.
   - **Contraseña:** mínimo 6 caracteres (se recomienda contraseña robusta).
3. Iniciar sesión y crear un registro de prueba (empresa o contacto), luego recargar la página para confirmar persistencia en Neon.
4. Desde el menú de administración de usuarios (**Users / Sales**), pre-crear las cuentas `@cuc.edu.co` de los colaboradores autorizados a usar el CRM.

### Paso 4 — Registro de Aplicación en Microsoft Entra ID (A cargo del Departamento de TI — CUC)

Debido a que las cuentas sin rol administrativo en el tenant de la CUC (`Id. de inquilino: 0507e5ce-...`) tienen restringido el acceso a **Registros de aplicaciones** (`HTTP 401`), el Departamento de TI debe ejecutar este registro una única vez (sin costo adicional):

1. Ingresar a **Microsoft Entra admin center** (`https://entra.microsoft.com`) con un rol con permiso de registro de aplicaciones.
2. Ir a **Identidad → Aplicaciones → Registros de aplicaciones → + Nuevo registro**:
   - **Nombre:** `CRM Edu CUC`
   - **Tipos de cuenta admitidos:** *Solo cuentas de este directorio organizativo (Universidad de la Costa - CUC solo: un único inquilino / Single tenant)*.
   - **URI de redireccionamiento (Plataforma: Web):**
     ```text
     https://crm-edu-maest-doct.vercel.app/api/auth/microsoft/callback
     ```
3. En **Certificados y secretos → Secretos de cliente → Nuevo secreto de cliente**, generar un secreto (vigencia recomendada: 12 o 24 meses) y copiar su **Valor** (*Value*).
4. En **Permisos de API**, verificar/mantener únicamente los permisos delegados mínimos de **Microsoft Graph**:
   - `openid`
   - `profile`
   - `email`
   *(Si la política del tenant bloquea el consentimiento de usuario, hacer clic una sola vez en **Conceder consentimiento de administrador**).*
5. Entregar de forma segura al responsable del proyecto los 3 parámetros:
   - `Application (client) ID`
   - `Client Secret (Value)`
   - `Directory (tenant) ID`

### Paso 5 — Activación de Microsoft SSO en Vercel
1. Una vez recibidas las credenciales de TI (y aplicados los ajustes de la Sección 3.4), agregar en **Vercel → Settings → Environment Variables**:
   - `VITE_MICROSOFT_SSO_ENABLED` = `true`
   - `VITE_ALLOWED_EMAIL_DOMAIN` = `cuc.edu.co`
   - `ALLOWED_EMAIL_DOMAIN` = `cuc.edu.co`
   - `MICROSOFT_CLIENT_ID` = *(Application client ID)*
   - `MICROSOFT_CLIENT_SECRET` = *(Client secret Value)*
   - `MICROSOFT_TENANT_ID` = *(Directory tenant ID)*
   - `MICROSOFT_AUTO_PROVISION` = `false`
2. Ejecutar un **Redeploy** en Vercel para regenerar `dist/config.js` con las variables `VITE_*`.

### Paso 6 — Extensiones opcionales futuras (capa gratuita)
- **Vercel Blob (`BLOB_READ_WRITE_TOKEN`):** Solo si a futuro se cargan adjuntos/logos pesados y se desea migrarlos fuera del almacenamiento Base64 por defecto.
- **Resend (`RESEND_API_KEY`, `EMAIL_FROM`):** Solo si se requiere envío automático de correos de recuperación de contraseña (las cuentas que ingresan por Microsoft gestionan su contraseña directamente en Entra ID).

---

## 5. Matriz de Variables de Entorno

| Variable | Ámbito | Obligatoria | Descripción |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend (Vercel / `.env`) | Sí | Cadena PostgreSQL de Neon (directa en local para migrar; `-pooler` en Vercel). |
| `AUTH_SECRET` | Backend (Vercel / `.env`) | Sí | Secreto de 32+ caracteres para firmar cookies JWT `HttpOnly`. |
| `VITE_MICROSOFT_SSO_ENABLED` | Frontend (build Vercel) | Para SSO | `true` muestra el botón de inicio de sesión con Microsoft. |
| `VITE_ALLOWED_EMAIL_DOMAIN` | Frontend (build Vercel) | Para SSO | `cuc.edu.co` (etiqueta informativa en el botón de login). |
| `ALLOWED_EMAIL_DOMAIN` | Backend (Vercel) | Para SSO | `cuc.edu.co` (validación estricta de dominio en servidor). |
| `MICROSOFT_CLIENT_ID` | Backend (Vercel) | Para SSO | Application (client) ID entregado por TI. |
| `MICROSOFT_CLIENT_SECRET` | Backend (Vercel) | Para SSO | Client secret Value entregado por TI. |
| `MICROSOFT_TENANT_ID` | Backend (Vercel) | Para SSO | Directory (tenant) ID institucional de la CUC. |
| `MICROSOFT_AUTO_PROVISION` | Backend (Vercel) | Para SSO | `false` para restringir el acceso únicamente a usuarios pre-creados por admin. |
| `BLOB_READ_WRITE_TOKEN` | Backend (Vercel) | No | Token de Vercel Blob (si se omite, usa Base64 Data URI). |
| `RESEND_API_KEY` / `EMAIL_FROM` | Backend (Vercel) | No | Envío de correos de recuperación de contraseña. |

---

## 6. Checklist de Verificación para Entrega con TI

- [ ] **Disponibilidad:** `https://crm-edu-maest-doct.vercel.app/` carga correctamente y responde `/api/init-state`.
- [ ] **Bootstrap Admin:** Cuenta administradora inicial creada y `/api/auth/signup` bloqueado (`403`) tras inicialización.
- [ ] **SSO Positivo:** Usuario `@cuc.edu.co` pre-creado por el administrador inicia sesión vía Microsoft Entra ID y mantiene sesión tras recargar la página.
- [ ] **SSO Negativo (No autorizado):** Usuario `@cuc.edu.co` **no** pre-creado en el CRM es rechazado con notificación clara en pantalla.
- [ ] **SSO Negativo (Dominio externo):** Cuenta fuera de `@cuc.edu.co` es rechazada por Entra ID (Single Tenant) y por validación de servidor.
- [ ] **Seguridad de credenciales:** `.env` excluido del repositorio Git; secretos cargados únicamente en Vercel Environment Variables.
