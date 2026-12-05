export interface RequestQueueOptions {
  /** Max concurrent in-flight tasks (protects Neon & Vercel free tiers). */
  maxConcurrent?: number;
  /** Max retries for transient errors (429/503 or read 502/504/network). */
  maxRetries?: number;
  /** Base backoff delay in ms before exponential multiplier + jitter. */
  baseDelayMs?: number;
  /** Per-attempt timeout in ms. */
  timeoutMs?: number;
}

interface QueueEntry<T> {
  task: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

const DEFAULT_MAX_CONCURRENT = 4;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 400;
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Bounded FIFO async task queue.
 * Prevents frontend bursts (Kanban reorders, bulk tags, CSV/JSON imports) from
 * launching dozens of simultaneous requests against Vercel Hobby / Neon Free.
 */
export class RequestQueue {
  private readonly maxConcurrent: number;
  private activeCount = 0;
  private readonly queue: QueueEntry<any>[] = [];

  constructor(maxConcurrent = DEFAULT_MAX_CONCURRENT) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ task, resolve, reject });
      this.drain();
    });
  }

  get pending(): number {
    return this.queue.length;
  }

  get active(): number {
    return this.activeCount;
  }

  private drain(): void {
    while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
      const entry = this.queue.shift()!;
      this.activeCount += 1;
      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          this.activeCount -= 1;
          this.drain();
        });
    }
  }
}

export function isIdempotentApiRequest(url: string, method = "GET"): boolean {
  const upper = method.toUpperCase();
  if (upper === "GET" || upper === "HEAD" || upper === "OPTIONS") {
    return true;
  }
  if (upper === "POST") {
    return (
      url.endsWith("/list") ||
      url.endsWith("/many") ||
      url.includes("/rpc/global-search")
    );
  }
  return false;
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a fetch call through a bounded RequestQueue with per-attempt timeout
 * and safe exponential backoff on Neon cold starts / transient 429 & 503 responses.
 */
export function createQueuedFetch(options: RequestQueueOptions = {}) {
  const queue = new RequestQueue(
    options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT,
  );
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return async function queuedFetch(
    url: string,
    init: RequestInit = {},
    fetchImpl: typeof fetch = fetch,
  ): Promise<Response> {
    const idempotent = isIdempotentApiRequest(url, init.method);

    return queue.enqueue(async () => {
      let lastError: unknown;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        if (init.signal?.aborted) {
          throw init.signal.reason ?? new DOMException("Aborted", "AbortError");
        }

        const controller = new AbortController();
        const onExternalAbort = () => controller.abort(init.signal?.reason);
        init.signal?.addEventListener("abort", onExternalAbort, { once: true });
        const timer = setTimeout(() => {
          controller.abort(
            new Error("La petición excedió el tiempo de espera."),
          );
        }, timeoutMs);

        try {
          const res = await fetchImpl(url, {
            ...init,
            signal: controller.signal,
          });

          const canRetryStatus =
            res.status === 429 ||
            res.status === 503 ||
            (idempotent && (res.status === 502 || res.status === 504));

          if (canRetryStatus && attempt < maxRetries) {
            const retryAfterMs = parseRetryAfterMs(
              res.headers.get("Retry-After"),
            );
            const jitter = Math.floor(Math.random() * 150);
            const delay =
              retryAfterMs ?? baseDelayMs * Math.pow(2, attempt) + jitter;
            await sleep(delay);
            continue;
          }

          return res;
        } catch (err) {
          lastError = err;
          if (init.signal?.aborted || !idempotent || attempt >= maxRetries) {
            throw err;
          }
          const jitter = Math.floor(Math.random() * 150);
          await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
        } finally {
          clearTimeout(timer);
          init.signal?.removeEventListener("abort", onExternalAbort);
        }
      }

      throw lastError ?? new Error("Request failed after retries");
    });
  };
}

export const neonQueuedFetch = createQueuedFetch();
