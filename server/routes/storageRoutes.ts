import { randomBytes } from "node:crypto";
import type { Pool } from "@neondatabase/serverless";
import { jsonResponse, type SessionSale } from "../auth.js";
import {
  deleteObjectFromR2,
  getObjectFromR2,
  getStorageUsage,
  isR2Configured,
  releaseStorageQuota,
  reserveStorageQuota,
  sanitizeStorageKey,
  StorageQuotaExceededError,
  uploadObjectToR2,
} from "../storage.js";

const MAX_UPLOAD_BYTES_R2 = 4 * 1024 * 1024;
const MAX_UPLOAD_BYTES_BASE64 = 3 * 1024 * 1024;

export async function handleStorageRoute(
  req: Request,
  url: URL,
  apiPath: string,
  db: Pool,
  currentSale: SessionSale,
): Promise<Response | null> {
  if (apiPath === "/storage/usage" && req.method === "GET") {
    const syncFromR2 =
      url.searchParams.get("sync") === "true" && currentSale.administrator;
    const usage = await getStorageUsage(db, { syncFromR2 });
    return jsonResponse({ data: usage });
  }

  if (apiPath.startsWith("/storage/") && req.method === "GET") {
    if (!isR2Configured()) {
      return jsonResponse(
        { message: "Cloudflare R2 storage is not configured." },
        501,
      );
    }

    const key = sanitizeStorageKey(apiPath.slice("/storage/".length));
    if (!key) {
      return jsonResponse({ message: "Invalid storage key" }, 400);
    }

    const r2Res = await getObjectFromR2(key);
    if (r2Res.status === 404) {
      return jsonResponse({ message: "File not found" }, 404);
    }
    if (!r2Res.ok) {
      return jsonResponse(
        { message: "No se pudo obtener el archivo del almacenamiento." },
        502,
      );
    }

    const contentType =
      r2Res.headers.get("content-type") || "application/octet-stream";
    const headers = new Headers({
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
    const contentLength = r2Res.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }
    if (
      contentType.toLowerCase().includes("html") ||
      contentType.toLowerCase().includes("svg")
    ) {
      const filename = key.split("/").pop() || "download";
      headers.set(
        "Content-Disposition",
        `attachment; filename="${filename.replace(/"/g, "")}"`,
      );
    }

    return new Response(r2Res.body, { status: 200, headers });
  }

  if (apiPath.startsWith("/storage/") && req.method === "DELETE") {
    if (!isR2Configured()) {
      return jsonResponse(
        { message: "Cloudflare R2 storage is not configured." },
        501,
      );
    }
    const key = sanitizeStorageKey(apiPath.slice("/storage/".length));
    if (!key) {
      return jsonResponse({ message: "Invalid storage key" }, 400);
    }

    // IDOR protection: only admins or the uploader can delete, and never if referenced in DB
    const { rows: metaRows } = await db.query<{ sales_id: number | null }>(
      `SELECT sales_id FROM public.storage_objects WHERE key = $1 LIMIT 1`,
      [key],
    );
    const meta = metaRows[0];
    if (!currentSale.administrator) {
      if (!meta || Number(meta.sales_id) !== Number(currentSale.id)) {
        return jsonResponse(
          { message: "No tienes permisos para eliminar este archivo." },
          403,
        );
      }
    }

    const { rows: refRows } = await db.query<{ ref_count: number }>(
      `SELECT (
         (SELECT count(*) FROM public.contact_notes cn, unnest(cn.attachments) a WHERE a->>'path' = $1) +
         (SELECT count(*) FROM public.deal_notes dn, unnest(dn.attachments) a WHERE a->>'path' = $1) +
         (SELECT count(*) FROM public.applicant_checklist ac WHERE ac.attachment_key = $1)
       )::int AS ref_count`,
      [key],
    );
    if (Number(refRows[0]?.ref_count ?? 0) > 0) {
      return jsonResponse(
        {
          message:
            "El archivo está referenciado por una nota o checklist activo y no puede eliminarse directamente.",
        },
        409,
      );
    }

    await deleteObjectFromR2(key);
    await releaseStorageQuota(db, key);
    return jsonResponse({ ok: true, key });
  }

  if (apiPath === "/upload" && req.method === "POST") {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonResponse({ message: "Missing file field" }, 400);
    }

    const useR2 = isR2Configured();
    const maxAllowedBytes = useR2
      ? MAX_UPLOAD_BYTES_R2
      : MAX_UPLOAD_BYTES_BASE64;
    if (file.size > maxAllowedBytes) {
      return jsonResponse(
        {
          message: `El archivo excede el límite máximo de ${Math.round(
            maxAllowedBytes / (1024 * 1024),
          )} MB.`,
        },
        413,
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `attachments/${Date.now()}-${randomBytes(4).toString("hex")}-${safeName}`;
    const mimeType = file.type || "application/octet-stream";

    if (useR2) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        await reserveStorageQuota(db, {
          key: filePath,
          sizeBytes: bytes.byteLength,
          contentType: mimeType,
          salesId: currentSale.id,
        });
      } catch (err) {
        if (err instanceof StorageQuotaExceededError) {
          return jsonResponse(
            {
              code: "storage_quota_exceeded",
              message: err.message,
              usedBytes: err.usedBytes,
              maxBytes: err.maxBytes,
              requestedBytes: err.requestedBytes,
            },
            507,
          );
        }
        throw err;
      }

      try {
        const uploaded = await uploadObjectToR2(filePath, bytes, mimeType);
        return jsonResponse({
          path: uploaded.key,
          src: uploaded.url,
          type: mimeType,
          title: file.name,
        });
      } catch (err) {
        await releaseStorageQuota(db, filePath).catch(() => {});
        throw err;
      }
    }

    // Local dev fallback when R2 is not configured
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    return jsonResponse({
      path: filePath,
      src: `data:${mimeType};base64,${base64}`,
      type: mimeType,
      title: file.name,
    });
  }

  return null;
}
