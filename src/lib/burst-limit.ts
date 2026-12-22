import type { Executor } from "@/db";
import { ipPlans, isLoopback, normalizeIp } from "@/lib/anti-scraping";
import { hitRateLimits, type LimitWindow } from "@/lib/rate-limit-db";

/**
 * A burst cap per client address for the counts that only matter in aggregate (phone taps,
 * listing views): Postgres's `rate_limits`, like the form limits, an IPv6 client counted by
 * its /64 (`ipPlans`). It decides only whether a count is kept, never what a visitor sees,
 * so it fails open: no address to count (or the loopback address outside production:
 * `next dev`, e2e runs), a database error, or a database slower than `waitMs`, and the
 * count goes ahead.
 */
export async function withinBurst(
  db: Executor,
  ip: string | null,
  windows: LimitWindow[],
  opts: { production?: boolean; waitMs?: number; now?: Date } = {},
): Promise<boolean> {
  if (!ip) return true;
  const address = normalizeIp(ip);
  const production = opts.production ?? process.env.NODE_ENV === "production";
  if (!production && isLoopback(address)) return true;
  const counted = Promise.all(
    ipPlans(address, windows, 1).map((p) => hitRateLimits(db, p.subject, p.windows, opts.now)),
  ).then(
    (results) => results.every((r) => r.ok),
    () => true,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), opts.waitMs ?? 1_500);
  });
  try {
    return await Promise.race([counted, late]);
  } finally {
    clearTimeout(timer);
  }
}
