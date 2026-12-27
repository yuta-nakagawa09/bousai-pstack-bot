export const MAX_CHAT_BODY_BYTES = 16 * 1024;

export interface RateLimiterOptions {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly maxEntries?: number;
  readonly now?: () => number;
}

export type RateLimitResult =
  | {
      readonly allowed: true;
      readonly remaining: number;
      readonly resetAt: number;
    }
  | {
      readonly allowed: false;
      readonly retryAfterSeconds: number;
      readonly resetAt: number;
    };

export interface RateLimiter {
  check(key: string): RateLimitResult;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const {
    windowMs,
    maxRequests,
    maxEntries = 2000,
    now = Date.now,
  } = options;
  const buckets = new Map<string, Bucket>();

  function pruneExpired(currentTime: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= currentTime) {
        buckets.delete(key);
      }
    }
  }

  return {
    check(key: string): RateLimitResult {
      const currentTime = now();
      const existing = buckets.get(key);

      if (!existing || existing.resetAt <= currentTime) {
        if (buckets.size >= maxEntries) {
          pruneExpired(currentTime);
        }
        if (buckets.size >= maxEntries) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
        const resetAt = currentTime + windowMs;
        buckets.set(key, { count: 1, resetAt });
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          resetAt,
        };
      }

      if (existing.count >= maxRequests) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((existing.resetAt - currentTime) / 1000),
        );
        return {
          allowed: false,
          retryAfterSeconds,
          resetAt: existing.resetAt,
        };
      }

      existing.count += 1;
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.count),
        resetAt: existing.resetAt,
      };
    },
  };
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length > 0) {
      return first;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length > 0) {
    return realIp;
  }

  return "anonymous";
}

function getExpectedHost(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    return forwardedHost.toLowerCase();
  }
  const host = request.headers.get("host")?.trim();
  if (host) {
    return host.toLowerCase();
  }
  return new URL(request.url).host.toLowerCase();
}

export function isAllowedOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin")?.trim();
  if (!origin) {
    return true;
  }

  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === getExpectedHost(request);
  } catch {
    return false;
  }
}
