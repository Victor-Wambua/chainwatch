/** Fixed-window in-memory limiter (single-process MVP; a shared-store variant is a documented follow-up). */
export interface LimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetSec: number;
}

export class RateLimiter {
  private buckets = new Map<string, { start: number; count: number }>();
  private now: () => number;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  hit(key: string, limit: number, windowMs: number): LimitResult {
    const t = this.now();
    let b = this.buckets.get(key);
    if (!b || t - b.start >= windowMs) {
      b = { start: t, count: 0 };
      this.buckets.set(key, b);
    }
    const resetSec = Math.max(1, Math.ceil((b.start + windowMs - t) / 1000));
    if (b.count >= limit) return { allowed: false, remaining: 0, limit, resetSec };
    b.count++;
    if (this.buckets.size > 50_000) this.sweep(windowMs);
    return { allowed: true, remaining: limit - b.count, limit, resetSec };
  }

  private sweep(windowMs: number): void {
    const t = this.now();
    for (const [k, v] of this.buckets) if (t - v.start >= windowMs) this.buckets.delete(k);
  }
}
