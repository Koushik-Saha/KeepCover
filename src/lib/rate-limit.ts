// In-memory fixed-window rate limiter. Right for one app container (the
// Coolify setup). If you ever run several replicas, move the buckets to a
// shared store (e.g. Postgres or Redis) so limits apply across them.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * Every limit in the app, in one place. Keys are per email, per user or per
 * IP address, as named. Numbers are generous for real people and tight for
 * scripts.
 */
export const LIMITS = {
  /** Magic-link emails per address (also stops someone flooding another person's inbox). */
  magicLinkEmail: { limit: 3, windowMs: 10 * MIN },
  /** Magic-link requests per IP, across all addresses. */
  magicLinkIp: { limit: 20, windowMs: HOUR },
  /** Pilot request form per IP. */
  pilotIp: { limit: 5, windowMs: HOUR },
  /** Adding a trusted helper sends an email to a typed address. */
  helperAdd: { limit: 3, windowMs: DAY },
  /** Creating/editing/deleting hour entries per user (offline sync can burst). */
  entryWrite: { limit: 120, windowMs: HOUR },
  /** File uploads per user (proof photos and exemption papers). */
  upload: { limit: 60, windowMs: HOUR },
  /** Exemption changes per user. */
  exemptionWrite: { limit: 60, windowMs: HOUR },
  /** Settings saves per user. */
  settingsWrite: { limit: 60, windowMs: HOUR },
  /** PDF packets per user (CPU heavy). */
  packet: { limit: 30, windowMs: HOUR },
  /** CSV exports / flyers per user. */
  export: { limit: 30, windowMs: HOUR },
  /** Join-code attempts per IP: makes guessing codes impractical. */
  joinCodeIp: { limit: 30, windowMs: HOUR },
  /** Navigator actions (log hours, send reminder) per navigator. */
  navigatorWrite: { limit: 200, windowMs: HOUR },
  /** Admin actions per admin. */
  adminWrite: { limit: 200, windowMs: HOUR },
  /** Email replies per member. */
  inbound: { limit: 20, windowMs: HOUR },
  /** Unsubscribe posts per IP. */
  stopIp: { limit: 30, windowMs: HOUR },
  /** Browser error reports per IP. */
  clientErrorIp: { limit: 20, windowMs: HOUR },
} as const;

export type LimitName = keyof typeof LIMITS;

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

/** Use a named limit. Returns false when the caller is over it. */
export function limit(name: LimitName, who: string): boolean {
  const { limit: n, windowMs } = LIMITS[name];
  return rateLimit(`${name}:${who}`, n, windowMs);
}

/**
 * The client's IP. Behind Coolify's proxy (Traefik) the proxy appends the
 * real address as the LAST X-Forwarded-For entry; earlier entries can be
 * sent by the client and are ignored.
 */
export function ipFrom(headers: Headers): string {
  return (headers.get("x-forwarded-for") ?? "").split(",").pop()?.trim() || headers.get("x-real-ip") || "local";
}
