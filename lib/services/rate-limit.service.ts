import "server-only";
import { connectDB } from "../db";
import { RateLimit } from "../models/RateLimit";
import { AppError } from "../http";

export interface RateLimitRule {
  name: string;
  limit: number;
  windowMs: number;
}

export const RATE_LIMITS = {
  login: { name: "login", limit: 10, windowMs: 15 * 60 * 1000 },
  register: { name: "register", limit: 5, windowMs: 60 * 60 * 1000 },
  suggestReply: { name: "suggest-reply", limit: 20, windowMs: 60 * 60 * 1000 },
  chatMessage: { name: "chat-message", limit: 30, windowMs: 60 * 1000 },
} satisfies Record<string, RateLimitRule>;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

async function increment(key: string, windowMs: number) {
  const now = new Date();
  const active = await RateLimit.findOneAndUpdate(
    { key, resetAt: { $gt: now } },
    { $inc: { count: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (active) return active;

  try {
    return await RateLimit.findOneAndUpdate(
      { key },
      { $set: { count: 1, resetAt: new Date(now.getTime() + windowMs) } },
      { upsert: true, returnDocument: "after" },
    ).lean();
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    return RateLimit.findOneAndUpdate({ key }, { $inc: { count: 1 } }, { returnDocument: "after" }).lean();
  }
}

export async function consumeRateLimit(rule: RateLimitRule, identifier: string): Promise<RateLimitResult> {
  await connectDB();
  const doc = await increment(`${rule.name}:${identifier}`, rule.windowMs);
  const count = doc?.count ?? 1;
  const resetAt = doc?.resetAt ? new Date(doc.resetAt).getTime() : Date.now() + rule.windowMs;
  return {
    allowed: count <= rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)),
  };
}

export async function enforceRateLimit(rule: RateLimitRule, identifier: string): Promise<void> {
  const result = await consumeRateLimit(rule, identifier);
  if (!result.allowed) {
    const minutes = Math.ceil(result.retryAfterSeconds / 60);
    throw new AppError(
      429,
      `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      undefined,
      { "Retry-After": String(result.retryAfterSeconds) },
    );
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
