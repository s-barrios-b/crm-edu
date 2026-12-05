import { describe, expect, it } from "vitest";
import {
  createQueuedFetch,
  isIdempotentApiRequest,
  RequestQueue,
} from "../src/components/atomic-crm/providers/neon/requestQueue.js";

describe("neon/requestQueue", () => {
  it("enforces maxConcurrent limit and preserves FIFO order", async () => {
    const queue = new RequestQueue(2);
    let current = 0;
    let peak = 0;
    const started: number[] = [];

    const makeTask = (id: number) => () =>
      new Promise<number>((resolve) => {
        started.push(id);
        current += 1;
        peak = Math.max(peak, current);
        setTimeout(() => {
          current -= 1;
          resolve(id);
        }, 15);
      });

    const results = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((id) => queue.enqueue(makeTask(id))),
    );

    expect(peak).toBe(2);
    expect(started).toEqual([1, 2, 3, 4, 5, 6]);
    expect(results).toEqual([1, 2, 3, 4, 5, 6]);
    expect(queue.active).toBe(0);
    expect(queue.pending).toBe(0);
  });

  it("continues draining the queue even if a task rejects", async () => {
    const queue = new RequestQueue(1);
    const p1 = queue.enqueue(async () => {
      throw new Error("boom");
    });
    const p2 = queue.enqueue(async () => "recovered");

    await expect(p1).rejects.toThrow("boom");
    await expect(p2).resolves.toBe("recovered");
    expect(queue.active).toBe(0);
    expect(queue.pending).toBe(0);
  });

  it("retries transient 503 and 429 responses with backoff", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ message: "busy" }), {
          status: 429,
          headers: { "Retry-After": "0" },
        });
      }
      if (calls === 2) {
        return new Response(JSON.stringify({ message: "waking up" }), {
          status: 503,
          headers: { "Retry-After": "0" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const queuedFetch = createQueuedFetch({
      maxConcurrent: 2,
      maxRetries: 2,
      baseDelayMs: 5,
      timeoutMs: 1000,
    });

    const res = await queuedFetch(
      "/api/data/tasks/list",
      { method: "POST" },
      mockFetch,
    );
    expect(res.status).toBe(200);
    expect(calls).toBe(3);
  });

  it("does not double-submit non-idempotent POST creates on 504 timeout", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response("gateway timeout", { status: 504 });
    };

    const queuedFetch = createQueuedFetch({
      maxConcurrent: 2,
      maxRetries: 2,
      baseDelayMs: 5,
      timeoutMs: 1000,
    });

    const res = await queuedFetch(
      "/api/data/tasks",
      { method: "POST" },
      mockFetch,
    );
    expect(res.status).toBe(504);
    expect(calls).toBe(1);
  });

  it("classifies idempotent vs mutating API endpoints accurately", () => {
    expect(isIdempotentApiRequest("/api/data/tasks/1", "GET")).toBe(true);
    expect(isIdempotentApiRequest("/api/data/tasks/list", "POST")).toBe(true);
    expect(isIdempotentApiRequest("/api/data/contacts/many", "POST")).toBe(
      true,
    );
    expect(isIdempotentApiRequest("/api/rpc/global-search", "POST")).toBe(true);
    expect(isIdempotentApiRequest("/api/data/tasks", "POST")).toBe(false);
    expect(isIdempotentApiRequest("/api/data/tasks/1", "PATCH")).toBe(false);
    expect(isIdempotentApiRequest("/api/data/tasks/1", "DELETE")).toBe(false);
  });
});
