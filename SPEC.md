# Spec-Driven Development (SDD): Autenticación Institucional Microsoft Entra ID y Operación en Vercel + Neon

**Versión:** 1.0.0  
**Estado:** Aprobada para implementación  
**Repositorio:** `crm-edu` (Atomic CRM sobre Vercel Hobby + Neon PostgreSQL)  
**URL de Producción:** `https://crm-edu-maest-doct.vercel.app/`

---

## 1. Contexto y Objetivo para el Agente

Este documento define la especificación ejecutable para completar la autenticación institucional con **Microsoft Entra ID (`@cuc.edu.co`)** en `crm-edu` sin romper el acceso por Email/Contraseña ni superar el límite de costo \$0 (1 sola Serverless Function en `api/index.ts`).

### Restricciones de Diseño
- **Arquitectura:** 100% *serverless* en Vercel (`api/index.ts` → `server/router.ts`) + Neon (`@neondatabase/serverless`).
- **Métodos de login:** Deben coexistir **ambos**: Email/Contraseña y botón de Microsoft Entra ID.
- **Política de acceso Microsoft (Opción B — Restringida):** NO se permite auto-registro abierto para cuentas `@cuc.edu.co`. Solo pueden iniciar sesión usuarios previamente creados por un administrador en `public.sales`.
- **Bootstrap Admin:** El primer usuario administrador se crea vía `/sign-up` con `sebastianbarriosbarrios@gmial.com` *(confirmar si es `@gmail.com` antes de ejecutar)*; luego `/api/auth/signup` queda bloqueado (`403`).

---

## 2. Especificación de Requisitos

### REQ-01: Validación estricta de Tenant e Issuer en Microsoft OIDC
- **Archivo objetivo:** `server/auth.ts`
- **Comportamiento requerido:**
  - En `GET /api/auth/microsoft/callback`, al verificar `tokenData.id_token` con `jwtVerify(...)`:
    - Validar `audience: clientId`.
    - Cuando `MICROSOFT_TENANT_ID` esté definido y sea distinto de `"common"`, validar explícitamente `issuer: "https://login.microsoftonline.com/" + tenantId + "/v2.0"`.
  - Validar que el email del token pertenezca al dominio configurado en `ALLOWED_EMAIL_DOMAIN` (ej. `cuc.edu.co`).

### REQ-02: Control de Auto-Provisión (`MICROSOFT_AUTO_PROVISION`)
- **Archivo objetivo:** `server/auth.ts`
- **Variable de entorno:** `MICROSOFT_AUTO_PROVISION` (string: `"true"` | `"false"`, por defecto `"false"` en producción).
- **Comportamiento requerido:**
  - Al recibir un callback válido de Microsoft con `email` y `oid`:
    1. Buscar en `public.auth_users` + `public.sales` por `u.microsoft_oid = $1 OR u.email = $2`.
    2. Si **existe** el usuario:
       - Si `s.disabled === true` → redirigir `302` a `/#/login?error=account_disabled`.
       - Si está activo → actualizar `microsoft_oid` si es necesario, emitir cookie `crm_edu_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS) y redirigir `302` a `/`.
    3. Si **NO existe** el usuario:
       - Si `process.env.MICROSOFT_AUTO_PROVISION !== "true"` → **rechazar** el acceso y redirigir `302` a `/#/login?error=user_not_authorized`.
       - Si `process.env.MICROSOFT_AUTO_PROVISION === "true"` → crear registro en `auth_users` y `sales` (comportamiento legacy).

### REQ-03: Visualización de Errores OAuth en Frontend
- **Archivo objetivo:** `src/components/atomic-crm/login/LoginPage.tsx`
- **Comportamiento requerido:**
  - Al montar `LoginPage`, leer `error` de `location.search` (`URLSearchParams`).
  - Mapear códigos conocidos a mensajes claros en español vía `notify(..., { type: "error" })`:
    - `account_disabled` → `"Tu cuenta está deshabilitada. Contacta al administrador."`
    - `user_not_authorized` → `"Tu correo institucional no está autorizado en el CRM. Solicita acceso al administrador."`
    - `microsoft_token_exchange_failed` | `microsoft_auth_error` | `missing_id_token` | `missing_microsoft_email` → `"No se pudo completar el inicio de sesión con Microsoft."`
    - Cualquier otro texto (ej. `"Solo se permiten cuentas @cuc.edu.co"`) → mostrar el texto decodificado directamente.
  - Limpiar el parámetro `error` de la URL con `navigate(..., { replace: true })` para evitar notificaciones duplicadas al recargar.

### REQ-04: Endpoints Backend para Cal.com API (Consulta de Disponibilidad y Creación de Reservas)
- **Archivo objetivo:** `server/router.ts` (manteniendo 1 sola Serverless Function en `api/index.ts`)
- **Variables de entorno:** `CAL_API_KEY`, `CAL_USERNAME` (ej. `sebastian-barrios-barrios`), `CAL_EVENT_SLUG` (ej. `30min`).
- **Comportamiento requerido:**
  - Todos los endpoints requieren sesión autenticada (`getSessionSale(req)`).
  - `GET /api/cal/slots?date=YYYY-MM-DD`:
    - Resuelve el `eventTypeId` numérico usando `CAL_USERNAME` + `CAL_EVENT_SLUG` vía Cal.com API v2 (con caché en memoria).
    - Consulta los horarios disponibles para la fecha solicitada y devuelve `{ slots: string[] }`.
  - `POST /api/cal/bookings`:
    - Recibe `{ contactId, name, email, start, notes? }`.
    - Crea la reserva en Cal.com API v2 usando `CAL_API_KEY` para el `eventTypeId` configurado.
    - Registra automáticamente una tarea (`public.tasks`) o nota (`public.contact_notes`) en Neon asociada al `contactId` con la fecha/hora y enlace de la reunión.

### REQ-05: Envío de Correo Enriquecido de Confirmación / Seguimiento (Gmail SMTP / Resend)
- **Archivos objetivo:** `server/mailer.ts`, `server/integrations.ts`, `server/router.ts`
- **Variables de entorno:** `GMAIL_USER` + `GMAIL_APP_PASSWORD` (prioritario) o `RESEND_API_KEY` + `EMAIL_FROM`, y `EMAIL_FROM_NAME`.
- **Comportamiento requerido:**
  - `POST /api/email/send` (requiere sesión autenticada):
    - Recibe `{ to, subject, html, signatureHtml?, attachments?, contactId? }`, donde `attachments` es un arreglo opcional de `{ filename, contentType, contentBase64 }` (máximo 5 archivos y **3 MB** totales decodificados).
    - Combina `html` con `signatureHtml` (si se envía) y despacha el correo vía **Gmail SMTP (`nodemailer`)** o **Resend** (`https://api.resend.com/emails`).
    - Si `contactId` está presente, registra una nota en `public.contact_notes` indicando el asunto, resumen del texto y nombres de los adjuntos enviados.

### REQ-06: UI en Ficha de Contacto para Agendar con Cal.com y Enviar Correo Enriquecido
- **Archivo objetivo:** `src/components/atomic-crm/contacts/ContactIntegrationsActions.tsx`
- **Comportamiento requerido:**
  - Agregar acción **"Agendar reunión (Cal.com)"** que abra un modal para elegir fecha, consultar horarios disponibles (`GET /api/cal/slots`) y confirmar la reserva (`POST /api/cal/bookings`) pre-llenando nombre y correo del contacto.
  - Agregar acción **"Enviar correo"** que abra un modal con:
    - Editor de texto enriquecido (negrita, cursiva, subrayado, listas, enlaces) sanitizado con `DOMPurify`.
    - Firma de correo opcional y editable (persistida en `localStorage` por usuario).
    - Selector de adjuntos (imágenes y documentos) con validación de máximo 5 archivos y **3 MB** totales.

---

## 3. Contratos de Variables de Entorno

| Variable | Requerida | Valor esperado |
| --- | --- | --- |
| `DATABASE_URL` | Sí | Cadena **pooled** (`-pooler`) de Neon en Vercel. |
| `AUTH_SECRET` | Sí | Secreto HS256 de 32+ caracteres. |
| `VITE_MICROSOFT_SSO_ENABLED` | Para SSO | `"true"` |
| `VITE_ALLOWED_EMAIL_DOMAIN` | Para SSO | `"cuc.edu.co"` |
| `ALLOWED_EMAIL_DOMAIN` | Para SSO | `"cuc.edu.co"` |
| `MICROSOFT_CLIENT_ID` | Para SSO | Application (client) ID de Entra ID. |
| `MICROSOFT_CLIENT_SECRET` | Para SSO | Client secret Value de Entra ID. |
| `MICROSOFT_TENANT_ID` | Para SSO | Directory (tenant) ID de la CUC. |
| `MICROSOFT_AUTO_PROVISION` | Para SSO | `"false"` (solo usuarios pre-creados). |
| `CAL_API_KEY` | Para Cal.com | API Key de Cal.com (`cal_live_...`). |
| `CAL_USERNAME` | Para Cal.com | Usuario de Cal.com (ej. `sebastian-barrios-barrios`). |
| `CAL_EVENT_SLUG` | Para Cal.com | Slug del tipo de evento (ej. `30min`). |
| `RESEND_API_KEY` | Para Resend | API Key de Resend (`re_...`). |
| `EMAIL_FROM` | Para Resend | Remitente configurado en Resend. |

---

## 4. Criterios de Aceptación (Gherkin)

### AC-01: Usuario `@cuc.edu.co` pre-creado inicia sesión
- **Dado** que existe un usuario activo en `public.sales` con email `docente@cuc.edu.co`
- **Cuando** hace clic en *"Iniciar sesión con Microsoft (@cuc.edu.co)"* y completa el login en Entra ID
- **Entonces** `/api/auth/microsoft/callback` valida `aud`, `iss` y dominio, emite la cookie `crm_edu_session` y redirige a `/`.

### AC-02: Usuario `@cuc.edu.co` NO pre-creado es rechazado
- **Dado** que `MICROSOFT_AUTO_PROVISION=false` y `nuevo@cuc.edu.co` no existe en `public.sales`
- **Cuando** completa el login en Entra ID
- **Entonces** el backend redirige a `/#/login?error=user_not_authorized` sin crear registros en `auth_users` ni `sales`, y `LoginPage` muestra la notificación de error.

### AC-03: Usuario deshabilitado es rechazado
- **Dado** que un usuario existe en `public.sales` con `disabled = true`
- **Cuando** intenta ingresar por Email/Contraseña o por Microsoft Entra ID
- **Entonces** el acceso es denegado y `LoginPage` muestra el mensaje correspondiente.

### AC-04: Admin agenda reunión con un cliente vía Cal.com API
- **Dado** que el Admin está autenticado y abre la ficha de un contacto con email válido
- **Cuando** selecciona fecha y horario disponible en el modal de Cal.com y confirma
- **Entonces** `POST /api/cal/bookings` crea la reserva en Cal.com y guarda el registro asociado al contacto en Neon.

### AC-05: Admin envía correo enriquecido con firma y adjuntos
- **Dado** que el usuario está autenticado y abre la ficha de un contacto
- **Cuando** aplica formato HTML, activa su firma, adjunta imágenes o documentos (<= 3 MB totales) y envía desde el modal de correo
- **Entonces** `POST /api/email/send` despacha el correo (vía Gmail SMTP o Resend) con el HTML, la firma y los adjuntos, y registra la nota en el contacto.

---

## 5. Plan de Verificación Automatizada

Todo agente que implemente esta especificación debe ejecutar y aprobar antes de finalizar:

```powershell
npx vitest run --project server --project scripts
npm run typecheck
npm run build
```
