import { demoDataMode } from "@/lib/demo-mode";
import { env } from "@/lib/env";
import { previewPassword } from "@/lib/preview-gate";

/**
 * IndexNow: tells Bing, and the engines it shares with, which of our URLs changed.
 *
 * Pings go out only from the live site: VERCEL_ENV is "production" and NEXT_PUBLIC_SITE_URL is
 * the real domain. A preview, a local run and the tests never send one. The one exception is
 * `live: true`, which only scripts/indexnow-bulk.ts passes, for its `--live` flag. Whatever
 * the caller gives, only the real domain's URLs are ever sent.
 */

export const INDEXNOW_ORIGIN = "https://adamsrealtyga.com";
const ENDPOINT = "https://api.indexnow.org/indexnow";

/**
 * Proves the domain is ours: IndexNow reads it back from /<key>.txt (in public/). Public by
 * design. A different INDEXNOW_KEY needs its own file there.
 */
export const INDEXNOW_KEY = env.INDEXNOW_KEY ?? "8011404b51c5844e7d61b91ea94f40a0";

/** IndexNow's limit on URLs per request. */
export const INDEXNOW_BATCH = 10_000;

/** Short, as the cron sync waits for it with at most 15 s of its time limit left. */
const TIMEOUT_MS = 5_000;

export type IndexNowResult = {
  /** URLs IndexNow accepted. */
  sent: number;
  /** Why nothing was sent. */
  skipped?: "not-production" | "no-urls";
  /** One line per request that failed. */
  errors: string[];
};

/** Whether this deployment may ping: the live site, open to the public, on real listings. */
export function indexNowEnabled(): boolean {
  return (
    process.env.VERCEL_ENV === "production" &&
    env.NEXT_PUBLIC_SITE_URL === INDEXNOW_ORIGIN &&
    !previewPassword() &&
    !demoDataMode()
  );
}

/** The live site's URLs among `urls` (or its paths), each once, without fragments or trailing slashes. */
export function indexNowUrls(urls: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const raw of urls) {
    const url = URL.parse(raw, INDEXNOW_ORIGIN);
    if (url?.origin !== INDEXNOW_ORIGIN) continue;
    const path = url.pathname.replace(/\/+$/, "");
    out.add(`${url.origin}${path || "/"}${url.search}`);
  }
  return [...out];
}

/**
 * Pings IndexNow with the changed URLs, 10,000 per request. Never throws: a failure is logged
 * and returned, so a search ping can't break the sync that sent it.
 */
export async function pingIndexNow(
  urls: Iterable<string>,
  { live = false }: { live?: boolean } = {},
): Promise<IndexNowResult> {
  if (!live && !indexNowEnabled()) return { sent: 0, skipped: "not-production", errors: [] };
  const list = indexNowUrls(urls);
  if (!list.length) return { sent: 0, skipped: "no-urls", errors: [] };
  const result: IndexNowResult = { sent: 0, errors: [] };
  for (let i = 0; i < list.length; i += INDEXNOW_BATCH) {
    const urlList = list.slice(i, i + INDEXNOW_BATCH);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host: new URL(INDEXNOW_ORIGIN).host,
          key: INDEXNOW_KEY,
          keyLocation: `${INDEXNOW_ORIGIN}/${INDEXNOW_KEY}.txt`,
          urlList,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // 200, or 202 while IndexNow checks the key file.
      if (res.ok) result.sent += urlList.length;
      else result.errors.push(`HTTP ${res.status} for ${urlList.length} URLs`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      result.errors.push(`${reason} for ${urlList.length} URLs`);
    }
  }
  for (const error of result.errors) console.error(`[indexnow] ping failed: ${error}`);
  return result;
}

/**
 * For pages built from listings: call it with the paths ("/areas/gainesville/no-hoa",
 * "/schools/…") whose listing count just changed. Same rules as `pingIndexNow`.
 */
export function pingCountChanges(paths: Iterable<string>): Promise<IndexNowResult> {
  return pingIndexNow(paths);
}
