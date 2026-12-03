import { afterEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { clientIp, consumeRateLimit, enforceRateLimit } from "@/lib/services/rate-limit.service";

setupTestDb();

const rule = { name: "test", limit: 3, windowMs: 60_000 };

afterEach(() => {
  vi.useRealTimers();
});

describe("rate limiting", () => {
  it("allows requests up to the limit, then blocks", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(rule, "1.2.3.4"));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[2].remaining).toBe(0);
  });

  it("tracks each client separately", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit(rule, "1.1.1.1");
    expect((await consumeRateLimit(rule, "2.2.2.2")).allowed).toBe(true);
  });

  it("throws a 429 with Retry-After once the limit is exceeded", async () => {
    for (let i = 0; i < 3; i++) await enforceRateLimit(rule, "5.5.5.5");
    const error = await enforceRateLimit(rule, "5.5.5.5").catch((e) => e);
    expect(error.status).toBe(429);
    expect(Number(error.headers["Retry-After"])).toBeGreaterThan(0);
  });

  it("starts a fresh window after the old one expires", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit(rule, "9.9.9.9");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + rule.windowMs + 1000);
    expect((await consumeRateLimit(rule, "9.9.9.9")).allowed).toBe(true);
  });

  it("reads the client IP from proxy headers", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientIp(req)).toBe("203.0.113.7");
    expect(clientIp(new Request("http://x"))).toBe("unknown");
  });
});
