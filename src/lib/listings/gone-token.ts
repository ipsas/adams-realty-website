import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The pass the 410 route handler (src/app/listing-gone) shows the proxy when it fetches the
 * gone-listing page it serves (GONE_VIEW_PATH): HMAC-SHA256 of the slug, keyed by
 * BETTER_AUTH_SECRET, in hex. Only the server makes one, so a request for that page without
 * it came from outside and gets a 404. Pure: the secret is passed in.
 */

/** The gone-listing page's own address (src/app/(site)/listing-gone-view). */
export const GONE_VIEW_PATH = "/listing-gone-view";
/** The request header the token travels in. */
export const GONE_TOKEN_HEADER = "x-listing-gone-token";

/** Keeps these MACs apart from anything else signed with the same secret. */
const PURPOSE = "listing-gone-v1:";
const HEX_TOKEN = /^[0-9a-f]{64}$/;

export function goneToken(slug: string, secret: string): string {
  return createHmac("sha256", secret).update(PURPOSE + slug).digest("hex");
}

/** Whether `token` is `goneToken(slug, secret)`, compared in constant time. */
export function validGoneToken(
  slug: string,
  token: string | null | undefined,
  secret: string,
): boolean {
  if (!token || !HEX_TOKEN.test(token)) return false;
  return timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(goneToken(slug, secret), "hex"));
}

/**
 * Whether `path` is `<base>/<slug>`, one segment and not percent-encoded, with `token` the
 * slug's: the proxy's own rewrite to the 410 handler, which carries it.
 */
export function signedGonePath(
  base: string,
  path: string,
  token: string | null | undefined,
  secret: string,
): boolean {
  const slug = path.startsWith(`${base}/`) ? path.slice(base.length + 1) : "";
  return /^[^/%]+$/.test(slug) && validGoneToken(slug, token, secret);
}
