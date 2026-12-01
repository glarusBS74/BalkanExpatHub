import "server-only";

/**
 * Minimal in-memory sliding-window limiter.
 * NOTE: state is per server instance. On serverless / multi-instance hosting put
 * Cloudflare Turnstile and/or Upstash Ratelimit in front of the public endpoints;
 * this is a last-resort brake, not the primary defence.
 */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) buckets.clear(); // crude memory bound
  return true;
}
