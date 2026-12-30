import { createHash, createHmac } from "node:crypto";
import type { Pool } from "@neondatabase/serverless";

export interface R2Config {
  endpoint: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl?: string;
}

export interface StorageUsageSummary {
  usedBytes: number;
  maxBytes: number;
  remainingBytes: number;
  usedPercent: number;
  fileCount: number;
}

/**
 * Hard ceiling of 9 GB (decimal = 9,000,000,000 bytes) to stay safely below
 * Cloudflare R2's 10 GB (10,000,000,000 bytes) monthly free tier.
 */
export const MAX_R2_STORAGE_HARD_CAP_BYTES = 9_000_000_000;

const REGION = "auto";
const SERVICE = "s3";
const QUOTA_ADVISORY_LOCK_KEY = 902_109_000;

export class StorageQuotaExceededError extends Error {
  readonly usedBytes: number;
  readonly maxBytes: number;
  readonly requestedBytes: number;

  constructor(usedBytes: number, maxBytes: number, requestedBytes: number) {
    super(
      `Límite de almacenamiento de ${(maxBytes / 1_000_000_000).toFixed(1)} GB alcanzado. Elimina archivos antiguos antes de subir nuevos.`,
    );
    this.name = "StorageQuotaExceededError";
    this.usedBytes = usedBytes;
    this.maxBytes = maxBytes;
    this.requestedBytes = requestedBytes;
  }
}

export function getMaxStorageBytes(): number {
  const raw = Number(process.env.R2_MAX_STORAGE_BYTES);
  if (Number.isFinite(raw) && raw > 0) {
    // Never allow exceeding the 9 GB hard ceiling
    return Math.min(Math.floor(raw), MAX_R2_STORAGE_HARD_CAP_BYTES);
  }
  return MAX_R2_STORAGE_HARD_CAP_BYTES;
}

export function getR2Config(): R2Config | null {
  const endpoint = process.env.R2_ENDPOINT?.trim().replace(/\/+$/, "");
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");

  if (!endpoint || !bucketName || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    endpoint,
    bucketName,
    accessKeyId,
    secretAccessKey,
    ...(publicUrl ? { publicUrl } : {}),
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

export function sanitizeStorageKey(rawKey: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawKey).replace(/^\/+/, "");
  } catch {
    return null;
  }
  if (
    !decoded ||
    decoded.includes("..") ||
    decoded.includes("\\") ||
    !decoded.startsWith("attachments/")
  ) {
    return null;
  }
  return decoded;
}

function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function buildCanonicalUri(bucketName: string, key?: string): string {
  const keySegments = key ? key.split("/").filter(Boolean) : [];
  const segments = [bucketName, ...keySegments].map(encodeRfc3986);
  return `/${segments.join("/")}`;
}

function buildCanonicalQueryString(query?: Record<string, string>): string {
  if (!query) return "";
  const entries = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return entries.map(([k, v]) => `${k}=${v}`).join("&");
}

export function formatAmzDate(date: Date): {
  amzDate: string;
  dateStamp: string;
} {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8), // YYYYMMDD
  };
}

export function signR2Request(params: {
  config: R2Config;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  key?: string;
  query?: Record<string, string>;
  payload?: Uint8Array;
  contentType?: string;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, method, key, query, payload, contentType } = params;
  const now = params.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);

  const endpointUrl = new URL(config.endpoint);
  const host = endpointUrl.host;
  const canonicalUri = buildCanonicalUri(config.bucketName, key);
  const canonicalQueryString = buildCanonicalQueryString(query);
  const payloadHash = sha256Hex(payload ?? "");

  const headersToSign: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) {
    headersToSign["content-type"] = contentType;
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k].trim()}\n`)
    .join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, REGION);
  const kService = hmacSha256(kRegion, SERVICE);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    Authorization: authorization,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) {
    outHeaders["Content-Type"] = contentType;
  }

  const fullUrl = canonicalQueryString
    ? `${endpointUrl.origin}${canonicalUri}?${canonicalQueryString}`
    : `${endpointUrl.origin}${canonicalUri}`;

  return {
    url: fullUrl,
    headers: outHeaders,
  };
}

export async function uploadObjectToR2(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<{ key: string; url: string }> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Cloudflare R2 is not configured.");
  }

  const signed = signR2Request({
    config,
    method: "PUT",
    key,
    payload: body,
    contentType,
  });

  const res = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: Buffer.from(body),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloudflare R2 upload failed (${res.status}): ${errText}`);
  }

  const publicHref = config.publicUrl
    ? `${config.publicUrl}/${key}`
    : `/api/storage/${key}`;

  return { key, url: publicHref };
}

export async function getObjectFromR2(key: string): Promise<Response> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Cloudflare R2 is not configured.");
  }

  const signed = signR2Request({
    config,
    method: "GET",
    key,
  });

  return fetch(signed.url, {
    method: "GET",
    headers: signed.headers,
    signal: AbortSignal.timeout(15_000),
  });
}

export async function deleteObjectFromR2(key: string): Promise<void> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Cloudflare R2 is not configured.");
  }

  const signed = signR2Request({
    config,
    method: "DELETE",
    key,
  });

  const res = await fetch(signed.url, {
    method: "DELETE",
    headers: signed.headers,
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloudflare R2 delete failed (${res.status}): ${errText}`);
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function parseListObjectsV2Xml(xml: string): {
  objects: Array<{ key: string; sizeBytes: number }>;
  isTruncated: boolean;
  nextContinuationToken: string | null;
} {
  const objects: Array<{ key: string; sizeBytes: number }> = [];
  const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
  let match: RegExpExecArray | null;
  while ((match = contentsRegex.exec(xml)) !== null) {
    const block = match[1];
    const keyMatch = /<Key>([\s\S]*?)<\/Key>/.exec(block);
    const sizeMatch = /<Size>(\d+)<\/Size>/.exec(block);
    if (keyMatch && sizeMatch) {
      objects.push({
        key: decodeXmlEntities(keyMatch[1]),
        sizeBytes: Number(sizeMatch[1]),
      });
    }
  }

  const isTruncated = /<IsTruncated>true<\/IsTruncated>/i.test(xml);
  const tokenMatch =
    /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml);
  const nextContinuationToken = tokenMatch
    ? decodeXmlEntities(tokenMatch[1])
    : null;

  return { objects, isTruncated, nextContinuationToken };
}

/**
 * Lists all objects in the R2 bucket via S3 ListObjectsV2 (capped at 50 pages / 50k objects)
 * to measure true bucket usage directly from Cloudflare R2.
 */
export async function listR2BucketObjects(): Promise<
  Array<{ key: string; sizeBytes: number }>
> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Cloudflare R2 is not configured.");
  }

  const allObjects: Array<{ key: string; sizeBytes: number }> = [];
  let continuationToken: string | null = null;

  for (let page = 0; page < 50; page += 1) {
    const query: Record<string, string> = { "list-type": "2" };
    if (continuationToken) {
      query["continuation-token"] = continuationToken;
    }

    const signed = signR2Request({
      config,
      method: "GET",
      query,
    });

    const res = await fetch(signed.url, {
      method: "GET",
      headers: signed.headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Cloudflare R2 list failed (${res.status}): ${errText}`);
    }

    const xml = await res.text();
    const parsed = parseListObjectsV2Xml(xml);
    allObjects.push(...parsed.objects);

    if (!parsed.isTruncated || !parsed.nextContinuationToken) {
      break;
    }
    continuationToken = parsed.nextContinuationToken;
  }

  return allObjects;
}

/**
 * Reconciles public.storage_objects with actual objects present in Cloudflare R2.
 */
export async function syncStorageObjectsFromR2(
  db: Pool,
): Promise<StorageUsageSummary> {
  const r2Objects = await listR2BucketObjects();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [
      QUOTA_ADVISORY_LOCK_KEY,
    ]);

    const r2Keys = r2Objects.map((o) => o.key);
    if (r2Keys.length === 0) {
      await client.query("DELETE FROM public.storage_objects");
    } else {
      await client.query(
        "DELETE FROM public.storage_objects WHERE NOT (key = ANY($1::text[]))",
        [r2Keys],
      );
      const r2Sizes = r2Objects.map((o) => o.sizeBytes);
      await client.query(
        `INSERT INTO public.storage_objects (key, size_bytes)
         SELECT k, s
         FROM unnest($1::text[], $2::bigint[]) AS t(k, s)
         ON CONFLICT (key) DO UPDATE SET size_bytes = EXCLUDED.size_bytes`,
        [r2Keys, r2Sizes],
      );
    }

    const { rows } = await client.query<{
      used_bytes: number;
      file_count: number;
    }>(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes,
              COUNT(*)::int AS file_count
       FROM public.storage_objects`,
    );
    await client.query("COMMIT");

    return buildUsageSummary(
      Number(rows[0]?.used_bytes ?? 0),
      Number(rows[0]?.file_count ?? 0),
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function buildUsageSummary(
  usedBytes: number,
  fileCount: number,
  maxBytes = getMaxStorageBytes(),
): StorageUsageSummary {
  const safeUsed = Math.max(0, usedBytes);
  const remainingBytes = Math.max(0, maxBytes - safeUsed);
  const usedPercent =
    maxBytes > 0
      ? Math.min(100, Number(((safeUsed / maxBytes) * 100).toFixed(2)))
      : 100;
  return {
    usedBytes: safeUsed,
    maxBytes,
    remainingBytes,
    usedPercent,
    fileCount,
  };
}

export async function getStorageUsage(
  db: Pool,
  options?: { syncFromR2?: boolean },
): Promise<StorageUsageSummary> {
  if (options?.syncFromR2 && isR2Configured()) {
    return syncStorageObjectsFromR2(db);
  }
  const { rows } = await db.query<{ used_bytes: number; file_count: number }>(
    `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes,
            COUNT(*)::int AS file_count
     FROM public.storage_objects`,
  );
  return buildUsageSummary(
    Number(rows[0]?.used_bytes ?? 0),
    Number(rows[0]?.file_count ?? 0),
  );
}

/**
 * Atomically checks and reserves quota under a PostgreSQL transaction advisory lock.
 * Guarantees concurrent uploads can NEVER push total R2 storage above the 9 GB ceiling.
 */
export async function reserveStorageQuota(
  db: Pool,
  params: {
    key: string;
    sizeBytes: number;
    contentType: string;
    salesId: number;
  },
): Promise<StorageUsageSummary> {
  const maxBytes = getMaxStorageBytes();
  if (params.sizeBytes > maxBytes) {
    throw new StorageQuotaExceededError(0, maxBytes, params.sizeBytes);
  }

  // If tracking table is empty, check R2 once to account for any pre-existing bucket objects
  const initialCount = await db.query<{ file_count: number }>(
    `SELECT COUNT(*)::int AS file_count FROM public.storage_objects`,
  );
  if (Number(initialCount.rows[0]?.file_count ?? 0) === 0 && isR2Configured()) {
    await syncStorageObjectsFromR2(db);
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [
      QUOTA_ADVISORY_LOCK_KEY,
    ]);

    const { rows } = await client.query<{
      used_bytes: number;
      file_count: number;
    }>(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used_bytes,
              COUNT(*)::int AS file_count
       FROM public.storage_objects`,
    );
    const usedBytes = Number(rows[0]?.used_bytes ?? 0);
    const fileCount = Number(rows[0]?.file_count ?? 0);

    if (usedBytes + params.sizeBytes > maxBytes) {
      await client.query("ROLLBACK");
      throw new StorageQuotaExceededError(
        usedBytes,
        maxBytes,
        params.sizeBytes,
      );
    }

    await client.query(
      `INSERT INTO public.storage_objects (key, size_bytes, content_type, sales_id)
       VALUES ($1, $2, $3, $4)`,
      [params.key, params.sizeBytes, params.contentType, params.salesId],
    );
    await client.query("COMMIT");

    return buildUsageSummary(
      usedBytes + params.sizeBytes,
      fileCount + 1,
      maxBytes,
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function releaseStorageQuota(
  db: Pool,
  key: string,
): Promise<void> {
  await db.query(`DELETE FROM public.storage_objects WHERE key = $1`, [key]);
}
