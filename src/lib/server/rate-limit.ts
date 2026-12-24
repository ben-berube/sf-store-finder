/**
 * A fixed-window limit per key, held in memory. Each server instance counts on
 * its own, which is enough to stop one client from running up the bill.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const windows = new Map<string, { start: number; count: number }>();

  return function allow(key: string, now = Date.now()): boolean {
    const window = windows.get(key);
    if (!window || now - window.start >= windowMs) {
      if (windows.size > 5_000) windows.clear();
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    if (window.count >= limit) return false;
    window.count += 1;
    return true;
  };
}

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
