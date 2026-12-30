import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "../context";

type Bucket = { fails: number[]; lockedUntil: number };

// In-memory per-instance limiter (single-container deployment). Resets on restart.
const buckets = new Map<string, Bucket>();

function prune(b: Bucket, windowMs: number, now: number) {
  b.fails = b.fails.filter((t) => now - t < windowMs);
}

export function clientIp(ctx: TrpcContext): string {
  const xff = ctx.req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return ctx.req.headers.get("x-real-ip") || "unknown";
}

export function assertNotLocked(key: string) {
  const now = Date.now();
  const b = buckets.get(key);
  if (b && b.lockedUntil > now) {
    const mins = Math.max(1, Math.ceil((b.lockedUntil - now) / 60000));
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `尝试次数过多，请约 ${mins} 分钟后再试`,
    });
  }
}

export function recordFailure(key: string, opts: { maxFails?: number; windowMs?: number; lockMs?: number } = {}) {
  const { maxFails = 5, windowMs = 10 * 60_000, lockMs = 10 * 60_000 } = opts;
  const now = Date.now();
  const b = buckets.get(key) || { fails: [], lockedUntil: 0 };
  prune(b, windowMs, now);
  b.fails.push(now);
  if (b.fails.length >= maxFails) {
    b.lockedUntil = now + lockMs;
    b.fails = [];
  }
  buckets.set(key, b);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.lockedUntil <= now && v.fails.every((t) => now - t > windowMs)) buckets.delete(k);
    }
  }
}

export function clearFailures(...keys: string[]) {
  for (const k of keys) buckets.delete(k);
}

// Simple sliding-window quota for non-credential actions (e.g. registration spam control)
const quotaBuckets = new Map<string, number[]>();

export function assertQuota(key: string, maxCount: number, windowMs: number, message: string) {
  const now = Date.now();
  const list = (quotaBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= maxCount) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message });
  }
  quotaBuckets.set(key, list);
}

export function recordQuota(key: string, windowMs: number) {
  const now = Date.now();
  const list = (quotaBuckets.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  quotaBuckets.set(key, list);
}
