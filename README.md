# CRM Edu

CRM educativo para la gestión de admisiones y seguimiento de posgrados (**Maestría en Educación** y **Doctorado en Educación**). Construido sobre React 19, `shadcn-admin-kit` / `ra-core`, Tailwind CSS v4, una única Serverless Function en Vercel y Neon PostgreSQL.

## Características principales

- **Embudo de posgrados:** Etapas `Interesado → Contactado → Inscrito → Entrevista → Admitido → Matriculado → No Interesado`, vista rápida modal e hitos visuales en notas.
- **Tabla de contactos esencial:** 7 columnas enfocadas en Nombre, Etapa, Correo / Teléfono, Programa, Temperatura, Tareas y Última modificación con autor.
- **Gestión de Periodos / Cohortes (`/periods`):** Apertura y cierre de periodos, periodo por defecto, selector global en el encabezado y protección de escritura en periodos cerrados (`server/periodGuard.ts`).
- **Web-to-Lead (`/interesado`):** Formulario público con asignación automática Round-Robin entre gestores activos.
- **Checklist documental en Cloudflare R2:** Subida privada autenticada con cuota estricta de **9 GB** controlada en `public.storage_objects`.
- **Comunicación integrada:**
  - Correo enriquecido sanitizado (`DOMPurify`), plantillas por etapa y firma editable sobre Gmail SMTP / Resend.
  - Agendamiento de reuniones con **Cal.com API v2** desde la ficha de contacto.
  - Diálogo de **WhatsApp** para seguimiento directo.
- **Tiempo real con Pusher (`mt1`):** Sincronización instantánea vía WebSocket autenticado en canal privado (`private-crm-edu` + `POST /api/pusher/auth`) y `BroadcastChannel` sin *polling* constante.
- **Consolidado y reportes:** Vistas guardadas (con filtro de periodo), gráficas Nivo, ordenamiento/autofiltros tipo Excel y alertas SLA por cron (`GET /api/cron/sla-alerts`).
- **Seguridad endurecida:** Protección CSRF por origen, headers HTTP/CSP en `vercel.json`, rate limiting distribuido en PostgreSQL (`public.auth_rate_limits`), OTP en servidor (`public.register_otps`), `crypto.scrypt` asíncrono y sanitización HTML en servidor (`server/security.ts`).
- **Interfaz institucional suave:** Componentes de selección y formularios estandarizados en español según `.agents/skills/soft-institutional-ui/SKILL.md`.

## Requisitos previos

- Node.js 24 LTS (ver `.nvmrc`)
- Una base de datos **Neon PostgreSQL** (`DATABASE_URL` *pooled*)
- Variables de entorno configuradas en `.env` (usa `.env.example` como plantilla)

## Cómo correrlo localmente

1. Instala las dependencias:

   ```sh
   npm install
   ```

2. Configura tu archivo `.env` a partir de `.env.example` (mínimo `DATABASE_URL` y `AUTH_SECRET`).

3. Aplica el esquema en Neon:

   ```sh
   npm run db:migrate
   ```

4. Crea el primer usuario administrador (requiere `ADMIN_EMAIL` y `ADMIN_PASSWORD` en `.env`):

   ```sh
   node --env-file=.env scripts/seed-admin.mjs
   ```

5. Inicia el servidor de desarrollo (frontend Vite + API local vía `scripts/viteApiPlugin.ts`):

   ```sh
   npm run dev
   ```

   Abre [http://localhost:5173/](http://localhost:5173/).

## Comandos útiles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor Vite con API local integrada |
| `npm run build` | Compila TypeScript y genera el bundle en `dist/` |
| `npm run typecheck` | Verificación de tipos (`tsconfig.app.json`) |
| `npm run lint` | Ejecuta ESLint con `--max-warnings 0` |
| `npm run prettier` | Verifica el formato con Prettier |
| `npm run test:server` | Pruebas unitarias de `server/` y `scripts/` (Vitest) |
| `npm run test:unit:app` | Pruebas unitarias del frontend (Vitest) |
| `npm run db:migrate` | Ejecuta las migraciones SQL en Neon |

## Documentación

- [CONTEXT.md](./CONTEXT.md) — Bitácora viva: estado actual, dónde quedamos, bloqueos y próximo paso.
- [docs/PRD.md](./docs/PRD.md) — Requerimientos, casos de uso y alcance del producto.
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Fases y tareas grandes hacia adelante.
- `docs/SDD.md` — Arquitectura y diseño técnico detallado *(archivo local ignorado por `.gitignore`)*.
- `CHANGELOG.md` — Referenciado por `ChangelogPage.tsx` *(actualmente ausente e ignorado por `.gitignore`; la página muestra un encabezado por defecto)*.
