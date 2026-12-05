# Historial de Cambios — CRM Edu

## 2026-12-04
- **Almacenamiento Cloudflare R2 con cuota dura de 9 GB:** Subida privada autenticada (`/api/upload`, `/api/storage/*`), bloqueo atómico de cuota en Neon y limpieza automática de adjuntos huérfanos.
- **Resiliencia y colas para Neon + Vercel:** Cola FIFO de peticiones en cliente con reintentos exponenciales, pool conservador en Neon, índices parciales en tareas y actualizaciones masivas por lote SQL.
- **Correo enriquecido:** Editor HTML sanitizado (`DOMPurify`), firma personalizable y adjuntos de imágenes/documentos (hasta 3 MB) sobre Gmail SMTP / Resend.
- **Integración Cal.com API v2:** Consulta de horarios y agendamiento directo desde la ficha de contacto.
- **Limpieza y refactorización modular:** Eliminación de artefactos legacy de Supabase/Marmelab y modularización del backend y componentes de contacto.
