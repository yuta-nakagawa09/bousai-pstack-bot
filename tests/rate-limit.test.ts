import { describe, expect, it } from "vitest";
import {
  createRateLimiter,
  extractClientIp,
  isAllowedOrigin,
} from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("allows requests up to maxRequests and blocks until window resets", () => {
    let now = 1_000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 2,
      now: () => now,
    });

    const r1 = limiter.check("203.0.113.10");
    expect(r1.allowed).toBe(true);
    if (r1.allowed) expect(r1.remaining).toBe(1);

    const r2 = limiter.check("203.0.113.10");
    expect(r2.allowed).toBe(true);
    if (r2.allowed) expect(r2.remaining).toBe(0);

    const r3 = limiter.check("203.0.113.10");
    expect(r3.allowed).toBe(false);
    if (!r3.allowed) expect(r3.retryAfterSeconds).toBe(60);

    // Independent client key is unaffected
    expect(limiter.check("198.51.100.7").allowed).toBe(true);

    // Window expires -> allowed again
    now += 60_001;
    expect(limiter.check("203.0.113.10").allowed).toBe(true);
  });

  it("prunes expired entries when reaching maxEntries", () => {
    let now = 0;
    const limiter = createRateLimiter({
      windowMs: 1_000,
      maxRequests: 1,
      maxEntries: 2,
      now: () => now,
    });

    expect(limiter.check("ip-1").allowed).toBe(true);
    expect(limiter.check("ip-2").allowed).toBe(true);

    now += 2_000;
    expect(limiter.check("ip-3").allowed).toBe(true);
    expect(limiter.check("ip-1").allowed).toBe(true);
  });
});

describe("extractClientIp", () => {
  it("prefers first IP in x-forwarded-for, then x-real-ip, then anonymous", () => {
    expect(
      extractClientIp(
        new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }),
      ),
    ).toBe("203.0.113.5");
    expect(extractClientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2",
    );
    expect(extractClientIp(new Headers())).toBe("anonymous");
  });
});

describe("isAllowedOrigin", () => {
  it("allows same-origin requests and requests without Origin", () => {
    const sameOrigin = new Request("https://bousai-pstack-bot.vercel.app/api/chat", {
      method: "POST",
      headers: {
        host: "bousai-pstack-bot.vercel.app",
        origin: "https://bousai-pstack-bot.vercel.app",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(isAllowedOrigin(sameOrigin)).toBe(true);

    const cliRequest = new Request("http://127.0.0.1:3107/api/chat", {
      method: "POST",
      headers: { host: "127.0.0.1:3107" },
    });
    expect(isAllowedOrigin(cliRequest)).toBe(true);
  });

  it("rejects cross-origin Origin headers, invalid Origin, and sec-fetch-site: cross-site", () => {
    const evilOrigin = new Request("https://bousai-pstack-bot.vercel.app/api/chat", {
      method: "POST",
      headers: {
        host: "bousai-pstack-bot.vercel.app",
        origin: "https://evil.example",
      },
    });
    expect(isAllowedOrigin(evilOrigin)).toBe(false);

    const crossSiteFetch = new Request(
      "https://bousai-pstack-bot.vercel.app/api/chat",
      {
        method: "POST",
        headers: {
          host: "bousai-pstack-bot.vercel.app",
          "sec-fetch-site": "cross-site",
        },
      },
    );
    expect(isAllowedOrigin(crossSiteFetch)).toBe(false);

    const malformedOrigin = new Request(
      "https://bousai-pstack-bot.vercel.app/api/chat",
      {
        method: "POST",
        headers: {
          host: "bousai-pstack-bot.vercel.app",
          origin: "not-a-valid-url",
        },
      },
    );
    expect(isAllowedOrigin(malformedOrigin)).toBe(false);
  });
});
