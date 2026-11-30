export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const PRUNE_MAP_THRESHOLD = 500;

const requestLog = new Map<string, number[]>();

function pruneStaleKeys(now: number, windowMs: number): void {
  const cutoff = now - windowMs;
  for (const [key, timestamps] of requestLog.entries()) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      requestLog.delete(key);
    } else {
      requestLog.set(key, active);
    }
  }
}

/**
 * Lightweight in-memory sliding-window rate limiter per client key.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number = DEFAULT_WINDOW_MS
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (requestLog.size > PRUNE_MAP_THRESHOLD) {
    pruneStaleKeys(now, windowMs);
  }

  const existing = requestLog.get(key) ?? [];
  const active = existing.filter((t) => t > cutoff);

  if (active.length >= maxRequests) {
    requestLog.set(key, active);
    const oldest = active[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldest + windowMs - now);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  active.push(now);
  requestLog.set(key, active);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Distributed sliding-window-style rate limiter backed by Upstash Redis REST API
 * when configured, gracefully falling back to in-memory limiting.
 */
export async function checkRateLimitAsync(
  key: string,
  maxRequests: number,
  windowMs: number = DEFAULT_WINDOW_MS
): Promise<RateLimitResult> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!redisUrl || !redisToken) {
    return checkRateLimit(key, maxRequests, windowMs);
  }

  const bucket = Math.floor(Date.now() / windowMs);
  const redisKey = `fixit:rl:${key}:${bucket}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1_500);

    const res = await fetch(`${redisUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, String(windowMs), "NX"],
      ]),
    }).finally(() => clearTimeout(timeoutId));

    if (!res.ok) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const data = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(data?.[0]?.result);
    if (!Number.isFinite(count) || count <= 0) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    if (count > maxRequests) {
      const nextBucketAt = (bucket + 1) * windowMs;
      const retryAfterMs = Math.max(1_000, nextBucketAt - Date.now());
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}
