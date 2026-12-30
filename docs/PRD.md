# PRD — Requerimientos del Producto (`crm-edu`)

**Versión:** 1.0  
**Última actualización:** 2026-12-30  
**Producto:** CRM Edu — Gestión de Admisiones de Posgrados (Maestría y Doctorado en Educación)

---

## 1. Propósito y Problema

Los equipos de admisiones de posgrados necesitan centralizar el ciclo de vida de cada aspirante desde el primer contacto hasta la matrícula, evitando hojas de cálculo dispersas, pérdida de seguimiento entre gestores y falta de visibilidad por periodo académico.

`crm-edu` ofrece un espacio único, rápido y de bajo costo operativo (Vercel Hobby + Neon PostgreSQL + Cloudflare R2) adaptado al proceso de **Maestría en Educación** y **Doctorado en Educación**.

## 2. Usuarios Objetivo y Roles

| Rol | Responsabilidades |
| --- | --- |
| **Administrador** | Gestiona usuarios, crea/abre/cierra periodos académicos (`/periods`), configura plantillas de correo, consulta reportes consolidados y audita el almacenamiento. |
| **Gestor / Asesor** | Atiende aspirantes asignados, actualiza etapas del embudo, registra notas y tareas, gestiona el checklist documental, agenda entrevistas en Cal.com y envía correos o mensajes por WhatsApp. |
| **Aspirante (Externo)** | Registra su interés a través del formulario público Web-to-Lead (`/interesado`) sin necesidad de cuenta. |

## 3. Requerimientos Funcionales

### RF-01: Autenticación y Control de Acceso
- Inicio de sesión por correo y contraseña con cookie de sesión (`HttpOnly`, solo por visita).
- Solo usuarios previamente creados en `public.sales` pueden acceder; el auto-registro público está cerrado por defecto (`PUBLIC_SIGNUP_ENABLED=true` + `ALLOWED_EMAIL_DOMAIN`) y `/api/auth/signup` está retirado (`410`).
- Verificación OTP persistida en servidor (`public.register_otps`) con HMAC-SHA256 + sal, expiración de 10 min y límite de 5 intentos; rate limiting distribuido en `public.auth_rate_limits` y `crypto.scrypt` asíncrono.
- Soporte opcional (deshabilitado por defecto) para Microsoft Entra ID mediante `MICROSOFT_SSO_ENABLED=true`.
- Cuentas deshabilitadas son rechazadas con mensaje claro en español.

### RF-02: Gestión de Aspirantes y Embudo de Posgrados
- Programas soportados: **Maestría en Educación** y **Doctorado en Educación**.
- Etapas del embudo: `Interesado → Contactado → Inscrito → Entrevista → Admitido → Matriculado → No Interesado`.
- Reordenamiento Kanban atómico y transaccional mediante `POST /api/rpc/reorder-deals` con reversión optimista en caso de error.
- Tabla de contactos esencial de 7 columnas: Nombre, Etapa, Correo / Teléfono, Programa, Temperatura, Tareas y Última modificación con autor, con ordenamiento múltiple y autofiltros tipo Excel (`tableSort.ts`, `ExcelColumnFilter.tsx`).
- Hitos visuales automáticos en notas al cambiar de etapa y sugerencias de tareas según la etapa (`nextStepSuggestions.ts`).
- Deduplicación de aspirantes y solicitudes de eliminación revisables por administradores.

### RF-03: Periodos / Cohortes Académicas
- CRUD de periodos (`/periods`) exclusivo para administradores (abrir/cerrar y definir periodo por defecto).
- Selector global de periodo en el encabezado.
- **Protección de periodos cerrados:** los gestores solo tienen acceso de lectura cuando el periodo seleccionado está cerrado.

### RF-04: Captación Web-to-Lead
- Formulario público en `/interesado` sin autenticación.
- Asignación automática **Round-Robin** entre gestores activos.

### RF-05: Checklist Documental y Almacenamiento
- Panel de checklist por contacto con subida privada de documentos a **Cloudflare R2**.
- Límite estricto de cuota de **9 GB** controlado desde base de datos (`public.storage_objects`).

### RF-06: Comunicación y Agendamiento
- **Correo enriquecido:** Editor HTML sanitizado (`DOMPurify`), plantillas por etapa, firma personalizable (persistida por usuario) y adjuntos (máx. 5 archivos / 3 MB) vía Gmail SMTP o Resend.
- **Cal.com API v2:** Consulta de disponibilidad y agendamiento de entrevistas desde la ficha de contacto.
- **WhatsApp:** Diálogo guiado para seguimiento rápido desde la ficha del aspirante.

### RF-07: Reportes, Vistas Guardadas y Alertas SLA
- Consolidado con gráficas (Nivo), exportación CSV protegida contra inyección de fórmulas (`safeExcelText.ts`), vistas guardadas por usuario (incluye `period`) y sincronización con el selector global de periodo.
- Endpoint cron `GET /api/cron/sla-alerts` protegido por `CRON_SECRET` para alertas de seguimiento.

### RF-08: Sincronización en Tiempo Real
- Propagación instantánea de cambios entre pestañas y usuarios mediante **Pusher Channels (`mt1`)** en canal privado autenticado (`private-crm-edu` + `POST /api/pusher/auth`) y `BroadcastChannel`.

## 4. Requerimientos No Funcionales

### RNF-01: Idioma y Localización
- 100% español por defecto (`lang="es"`, `date-fns/locale/es`, `spanishRaMessages.ts`, `spanishCrmMessages.ts`) y formateo numérico regional `es-CO` con alineación tabular (`tabular-nums`) en reportes y KPIs.

### RNF-02: Arquitectura PWA (Desktop-first con soporte móvil)
- **Uso principal en escritorio:** La aplicación se diseña como **PWA instalable orientada a escritorio** (`display: standalone`), priorizando densidad informativa (tabla de 7 columnas, tablero Kanban, reportes consolidados), fluidez de teclado y navegación en múltiples pestañas o ventanas instaladas sin pérdida de sesión.
- **Actualización y caché seguro:** Service Worker con actualización automática (`autoUpdate`) para assets estáticos y `NetworkFirst` para `config.js`. Los datos autenticados de `/api/*` **nunca** deben cachearse en el Service Worker; la persistencia transitoria en cliente se gestiona con TanStack Query y cola FIFO (`requestQueue.ts`).
- **Soporte móvil limpio:** En pantallas táctiles y PWA móvil debe garantizarse respeto a áreas seguras (`viewport-fit=cover`, `safe-area-inset-*`), altura dinámica (`dvh`), tamaño mínimo de `16px` en inputs sobre puntero táctil (`pointer: coarse`), sin destello gris nativo al tocar y paridad en las protecciones de periodos cerrados.

### RNF-03: Diseño Institucional, Semántica de Color y Estados de UI
- **Estilo institucional suave:** Cero `<select>` nativos bruscos; superficies, bordes y menús consistentes en modo claro y oscuro (`.agents/skills/soft-institutional-ui/SKILL.md`).
- **Significado semántico de colores:** Uso estricto de la paleta CUC para comunicar propósito sin ambigüedad (rojo institucional para acción primaria, verde para éxito/conversión, dorado/ámbar para advertencia/periodo cerrado/tibio, rojo destructivo para error/borrado, grises neutros para contenido secundario o deshabilitado).
- **Estados obligatorios en controles e interfaces:**
  - Todo control interactivo debe cubrir `default`, `hover` (solo en dispositivos con puntero fino), `active` (respuesta inmediata al presionar), `focus-visible`, `disabled` y `loading` (bloqueando envíos duplicados).
  - Toda acción destructiva (eliminar periodos, plantillas o registros) requiere diálogo de confirmación previo.
  - Toda consulta asíncrona debe distinguir explícitamente los estados `loading`, `empty` y `error` (con acción de reintento), sin quedar bloqueada en carga infinita.
- **Movimiento contenido y accesible:** Animaciones solo con propósito funcional (retroalimentación o continuidad espacial), duraciones breves (≤250 ms en UI cotidiana), sin animaciones en atajos de teclado o acciones repetitivas, y respeto estricto a `prefers-reduced-motion`.

### RNF-04: Accesibilidad, Costo Operativo y Resiliencia
- **Accesibilidad:** Jerarquía de encabezados única (`<h1>` por vista), `<Label htmlFor>` vinculado a controles, `aria-label` en botones solo-icono, contraste adecuado en modo claro/oscuro y navegación por teclado.
- **Costo operativo y resiliencia:** Optimizado para planes gratuitos/económicos (1 Serverless Function en Vercel, Neon *pooled*, R2 ≤ 9 GB) con cola FIFO en cliente (`requestQueue.ts`) y manejo uniforme de respuestas `401`/`429`/`503`.

## 5. Fuera de Alcance (por ahora)

- Campos de presupuesto o facturación comercial (eliminados del embudo educativo).
- Borrado físico directo de usuarios (se utiliza deshabilitación de cuentas).
- Integraciones aún por definir (ver [ROADMAP.md](./ROADMAP.md)): telemetría avanzada de WhatsApp, chatbot Ollama Cloud y formularios dinámicos OpnForm.
