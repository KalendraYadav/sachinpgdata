import type { NextRequest } from 'next/server';

interface BucketEntry {
  timestamps: number[];
}

const store = new Map<string, BucketEntry>();

export function clientIpFromRequest(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Simple sliding-window limiter per key. Protects public write/sign endpoints from bursts. */
export function checkRateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= limit) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, entry);
    return { allowed: false, retryAfterSec };
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  // Periodic cleanup to avoid unbounded memory growth
  if (store.size > 2000) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.every((t) => t <= cutoff)) store.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}
