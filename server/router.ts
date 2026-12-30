import { handleAuditRoute } from "./audit.js";
import { getSessionSale, handleAuthRoute, jsonResponse } from "./auth.js";
import { getDb, isTransientDbError, resetDbPool } from "./db.js";
import { handleCalRoute, handleEmailRoute } from "./integrations.js";
import { handleChecklistRoute } from "./routes/checklistRoutes.js";
import { handleCronRoute } from "./routes/cronRoutes.js";
import { handleDataRoute, handleRpcRoute } from "./routes/dataRoutes.js";
import { handleDeletionRequestsRoute } from "./routes/deletionRequestsRoutes.js";
import { handlePeriodsRoute } from "./routes/periodsRoutes.js";
import { handlePublicLeadRoute } from "./routes/publicLeadRoutes.js";
import { handleReportsRoute } from "./routes/reportsRoutes.js";
import { handleSavedViewsRoute } from "./routes/savedViewsRoutes.js";
import { handleStorageRoute } from "./routes/storageRoutes.js";
import { handleSyncRoute } from "./routes/syncRoutes.js";
import { handleTemplatesRoute } from "./routes/templatesRoutes.js";
import { handleUsersRoute } from "./routes/usersRoutes.js";
import { isSameOriginRequest } from "./security.js";

const MAX_IN_FLIGHT_REQUESTS = 20;
let inFlightRequests = 0;

export async function handleApiRequest(req: Request): Promise<Response> {
  if (inFlightRequests >= MAX_IN_FLIGHT_REQUESTS) {
    return new Response(
      JSON.stringify({
        message: "Servidor ocupado temporalmente. Reintentando...",
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "1",
        },
      },
    );
  }

  inFlightRequests += 1;
  try {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const apiPath = pathname.startsWith("/api")
      ? pathname.slice(4) || "/"
      : pathname;

    // CSRF protection for state-changing browser requests (skip public lead capture and cron)
    if (
      !apiPath.startsWith("/public/") &&
      !apiPath.startsWith("/cron/") &&
      !isSameOriginRequest(req)
    ) {
      return jsonResponse(
        { message: "Solicitud rechazada por validación de origen (CSRF)." },
        403,
      );
    }

    // 1. Public initialization state
    if (apiPath === "/init-state" && req.method === "GET") {
      const db = getDb();
      const { rows } = await db.query<{ is_initialized: number }>(
        "SELECT is_initialized FROM public.init_state LIMIT 1",
      );
      return jsonResponse({
        isInitialized: (rows[0]?.is_initialized ?? 0) > 0,
      });
    }

    // 2. Authentication endpoints
    if (apiPath.startsWith("/auth")) {
      return await handleAuthRoute(req, apiPath.slice(5) || "/");
    }

    // 2.1 Public Web-to-Lead endpoints (no session cookie required)
    if (apiPath.startsWith("/public/")) {
      const publicRes = await handlePublicLeadRoute(req, apiPath, getDb());
      if (publicRes) return publicRes;
    }

    // 2.2 Vercel Cron endpoints (protected via CRON_SECRET Bearer token)
    if (apiPath.startsWith("/cron/")) {
      const cronRes = await handleCronRoute(req, apiPath, getDb());
      if (cronRes) return cronRes;
    }

    // 3. Authenticated session guard
    const currentSale = await getSessionSale(req);
    if (!currentSale) {
      return jsonResponse({ message: "Unauthorized" }, 401);
    }

    const db = getDb();

    // 4. External integrations (Cal.com & Email)
    if (apiPath.startsWith("/cal")) {
      return await handleCalRoute(req, apiPath.slice(4) || "/", currentSale);
    }
    if (apiPath.startsWith("/email")) {
      return await handleEmailRoute(req, apiPath.slice(6) || "/", currentSale);
    }

    // 5. Storage (Cloudflare R2 + 9 GB cap), Checklist, Saved Views, Deletion Requests, Reports/Custom Fields, Audit, RPCs, Users, and CRUD Data
    const routed =
      (await handleStorageRoute(req, url, apiPath, db, currentSale)) ??
      (await handleSyncRoute(req, url, apiPath, db, currentSale)) ??
      (await handlePeriodsRoute(req, url, apiPath, db, currentSale)) ??
      (await handleChecklistRoute(req, url, apiPath, db, currentSale)) ??
      (await handleSavedViewsRoute(req, url, apiPath, db, currentSale)) ??
      (await handleDeletionRequestsRoute(req, url, apiPath, db, currentSale)) ??
      (await handleReportsRoute(req, url, apiPath, db, currentSale)) ??
      (await handleTemplatesRoute(req, apiPath, db, currentSale)) ??
      (await handleAuditRoute(req, url, apiPath, db, currentSale)) ??
      (await handleRpcRoute(req, apiPath, db, currentSale)) ??
      (await handleUsersRoute(req, url, apiPath, db, currentSale)) ??
      (await handleDataRoute(req, apiPath, db, currentSale));

    if (routed) {
      return routed;
    }

    return jsonResponse({ message: "API route not found" }, 404);
  } catch (error) {
    console.error("[API Error]", error);
    if (isTransientDbError(error)) {
      resetDbPool();
      return new Response(
        JSON.stringify({
          message:
            "La base de datos se está reconectando. Intenta nuevamente en unos segundos.",
        }),
        {
          status: 503,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "2",
          },
        },
      );
    }
    return jsonResponse(
      { message: "Error interno del servidor. Intenta nuevamente." },
      500,
    );
  } finally {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
  }
}
