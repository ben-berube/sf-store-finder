/**
 * Sliding-window limit per key, kept in memory. On serverless each instance
 * counts on its own, so this caps abuse of a paid upstream rather than
 * enforcing an exact quota.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();

  return function allow(key: string, now = Date.now()): boolean {
    const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    if (hits.size > 5_000) {
      for (const [other, times] of hits) {
        if (times.every((at) => now - at >= windowMs)) hits.delete(other);
      }
    }
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "anonymous";
}
