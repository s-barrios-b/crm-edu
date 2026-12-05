import { afterEach, describe, expect, it } from "vitest";
import {
  buildUsageSummary,
  formatAmzDate,
  getMaxStorageBytes,
  MAX_R2_STORAGE_HARD_CAP_BYTES,
  parseListObjectsV2Xml,
  sanitizeStorageKey,
  signR2Request,
  type R2Config,
} from "./storage.js";

const mockConfig: R2Config = {
  endpoint: "https://exampleaccount.r2.cloudflarestorage.com",
  bucketName: "crm-edu-storage",
  accessKeyId: "AKIAEXAMPLE",
  secretAccessKey: "SECRETEXAMPLE",
};

describe("server/storage (Cloudflare R2 + 9 GB cap)", () => {
  const originalMax = process.env.R2_MAX_STORAGE_BYTES;

  afterEach(() => {
    if (originalMax === undefined) {
      delete process.env.R2_MAX_STORAGE_BYTES;
    } else {
      process.env.R2_MAX_STORAGE_BYTES = originalMax;
    }
  });

  it("sanitizes valid attachment keys and rejects path traversal", () => {
    expect(sanitizeStorageKey("attachments/123-doc.pdf")).toBe(
      "attachments/123-doc.pdf",
    );
    expect(sanitizeStorageKey("/attachments/123-mi%20archivo.png")).toBe(
      "attachments/123-mi archivo.png",
    );
    expect(sanitizeStorageKey("attachments/../secret.txt")).toBeNull();
    expect(sanitizeStorageKey("../etc/passwd")).toBeNull();
    expect(sanitizeStorageKey("other-folder/file.txt")).toBeNull();
    expect(sanitizeStorageKey("attachments\\file.txt")).toBeNull();
  });

  it("formats AMZ dates deterministically in UTC", () => {
    const fixed = new Date("2026-12-04T20:15:30.123Z");
    expect(formatAmzDate(fixed)).toEqual({
      amzDate: "20261204T201530Z",
      dateStamp: "20261204",
    });
  });

  it("produces deterministic AWS SigV4 Authorization headers with sorted query params", () => {
    const fixed = new Date("2026-12-04T20:15:30.000Z");
    const signedPut = signR2Request({
      config: mockConfig,
      method: "PUT",
      key: "attachments/test file.txt",
      payload: new TextEncoder().encode("hello r2"),
      contentType: "text/plain",
      now: fixed,
    });

    expect(signedPut.url).toBe(
      "https://exampleaccount.r2.cloudflarestorage.com/crm-edu-storage/attachments/test%20file.txt",
    );
    expect(signedPut.headers["x-amz-date"]).toBe("20261204T201530Z");
    expect(signedPut.headers["Content-Type"]).toBe("text/plain");
    expect(signedPut.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261204\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );

    const signedList = signR2Request({
      config: mockConfig,
      method: "GET",
      query: { "list-type": "2", "continuation-token": "abc/123==" },
      now: fixed,
    });
    expect(signedList.url).toBe(
      "https://exampleaccount.r2.cloudflarestorage.com/crm-edu-storage?continuation-token=abc%2F123%3D%3D&list-type=2",
    );
  });

  it("never allows configured storage cap to exceed the 9 GB hard ceiling", () => {
    delete process.env.R2_MAX_STORAGE_BYTES;
    expect(getMaxStorageBytes()).toBe(9_000_000_000);
    expect(MAX_R2_STORAGE_HARD_CAP_BYTES).toBe(9_000_000_000);

    // Attempting to raise it above 9 GB is clamped to 9 GB
    process.env.R2_MAX_STORAGE_BYTES = "15000000000";
    expect(getMaxStorageBytes()).toBe(9_000_000_000);

    // Lowering it below 9 GB is respected
    process.env.R2_MAX_STORAGE_BYTES = "5000000000";
    expect(getMaxStorageBytes()).toBe(5_000_000_000);
  });

  it("parses S3 ListObjectsV2 XML responses accurately", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <ListBucketResult>
        <IsTruncated>true</IsTruncated>
        <NextContinuationToken>tok&amp;1</NextContinuationToken>
        <Contents><Key>attachments/a.pdf</Key><Size>1024</Size></Contents>
        <Contents><Key>attachments/b&amp;c.png</Key><Size>2048</Size></Contents>
      </ListBucketResult>`;
    const parsed = parseListObjectsV2Xml(xml);
    expect(parsed.isTruncated).toBe(true);
    expect(parsed.nextContinuationToken).toBe("tok&1");
    expect(parsed.objects).toEqual([
      { key: "attachments/a.pdf", sizeBytes: 1024 },
      { key: "attachments/b&c.png", sizeBytes: 2048 },
    ]);
  });

  it("computes storage usage summary cleanly", () => {
    const summary = buildUsageSummary(4_500_000_000, 120, 9_000_000_000);
    expect(summary).toEqual({
      usedBytes: 4_500_000_000,
      maxBytes: 9_000_000_000,
      remainingBytes: 4_500_000_000,
      usedPercent: 50,
      fileCount: 120,
    });
  });
});
