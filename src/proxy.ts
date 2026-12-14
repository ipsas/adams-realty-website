import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { hiddenAgentRedirect } from "@/lib/agents/hidden";
import { isListingDataPath, parseIpList } from "@/lib/anti-scraping";
import { proxyUser } from "@/lib/auth/proxy-session";
import { crawlerVerifier } from "@/lib/crawler-verify";
import { DEMO_ROBOTS_HEADER, demoDataMode, isDemoContentPath } from "@/lib/demo-mode";
import { env } from "@/lib/env";
import { guardListingData, type GuardDeps } from "@/lib/listing-guard";
import { parseGoneSlug, slugHash } from "@/lib/listings/gone-slug";
import {
  GONE_TOKEN_HEADER,
  GONE_VIEW_PATH,
  goneToken,
  signedGonePath,
  validGoneToken,
} from "@/lib/listings/gone-token";
import { findSlugByHash, listingSlugState } from "@/lib/listings/queries";
import { GATED_HEADERS, previewGate, previewPassword } from "@/lib/preview-gate";
import { hitRateLimits } from "@/lib/rate-limit-db";
import { vercelAliasRedirect } from "@/lib/vercel-alias-redirect";

/**
 * Runs on every request except Next's own files and a few public images (see
 * `config.matcher`). First the alias redirect, then the preview gate, then five jobs, by path:
 *
 * - Alias redirect (src/lib/vercel-alias-redirect.ts): a page load on the production alias,
 *   adams-realty-website.vercel.app, is a 301 to the same path and query on adamsrealtyga.com.
 * - Preview gate (src/lib/preview-gate.ts), only while PREVIEW_PASSWORD is set:
 *   visitors who haven't entered the password get the coming-soon page (page
 *   loads) or a 401 (everything else). No database: a cookie and an HMAC.
 * - Hidden agents (src/config/hidden-agents.ts): a page load of their profile is a 301 to
 *   /agents (`hiddenAgentRedirect`, no database).
 * - Listing data (search, listing and facet pages, the location API): anti-scraping
 *   (src/lib/listing-guard.ts, policy in src/lib/anti-scraping.ts).
 *   Self-declared HTTP libraries get a 403; each client IP (or signed-in
 *   buyer) is rate limited in Postgres, so the limits hold across serverless
 *   instances, and gets a branded 429 page when over. Staff, the office's
 *   addresses and DNS-verified Google/Bing crawlers aren't limited. If the
 *   database can't be reached the request goes through: the limiter must
 *   never take the site down.
 * - Gone listings: a /homes/<slug> gone for good (`listingSlugState`) is rewritten to
 *   /listing-gone/<slug>, a route handler that answers 410 with the page at
 *   /listing-gone-view/<slug> (the 410 can't be the rewrite's own: Vercel turns that into its
 *   platform error page). Both are a 404 to anyone asking for them directly; the rewrite
 *   and the handler's fetch of the page carry a token signing the slug
 *   (src/lib/listings/gone-token.ts). A slug no listing has, whose 7-character hash one
 *   listing's slug ends in (its address corrected since), is instead a 301 to that slug when
 *   the public may see that listing. It never redirects to a listing the public can't see
 *   (the Location would show its address): those old slugs get the 410 directly.
 * - Account pages: a fast, optimistic gate that bounces visitors with no
 *   session cookie to sign-in. It only checks that a cookie exists; real
 *   authorization happens in each page and server action via
 *   `src/lib/auth/session.ts` and `src/lib/auth/permissions.ts`.
 * - Demo-data mode (src/lib/demo-mode.ts): `X-Robots-Tag: noindex` on the
 *   pages that show sample data.
 *
 * The five jobs only act on their own paths (hidden agents' profiles, the listing paths,
 * GONE_PATH, GONE_VIEW_PATH, ACCOUNT_PATHS, DEMO_CONTENT_PATHS); every other request passes
 * through them untouched and without a database call.
 */

const deps: GuardDeps = {
  hit: (subject, windows, units) => hitRateLimits(db, subject, windows, new Date(), units),
  user: (request) => proxyUser(request, db, env.BETTER_AUTH_SECRET),
  verifyCrawler: (ip, engine) => crawlerVerifier.verify(ip, engine),
  officeIps: parseIpList(env.OFFICE_IPS),
  production: process.env.NODE_ENV === "production",
};

const ACCOUNT_PATHS = ["/dashboard", "/saved", "/account"];
/** The 410 route handler a gone listing's URL is rewritten to (src/app/listing-gone). */
const GONE_PATH = "/listing-gone";

export async function proxy(request: NextRequest) {
  const alias = vercelAliasRedirect(request);
  if (alias) return NextResponse.redirect(alias, 301);
  const path = request.nextUrl.pathname;
  const gate = await previewGate(request, previewPassword(), env.BETTER_AUTH_SECRET);
  if (gate.action === "redirect") {
    return gated(NextResponse.redirect(new URL(gate.location, request.url), 307));
  }
  if (gate.action === "deny") {
    return gated(
      new NextResponse("Preview access required.", {
        status: 401,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }),
    );
  }
  const response = await route(request, path);
  if (demoDataMode() && isDemoContentPath(path)) {
    response.headers.set("X-Robots-Tag", DEMO_ROBOTS_HEADER);
  }
  return gate.action === "pass" ? gated(response) : response;
}

/** While the gate is on: never indexed, never cached by a CDN or shared cache. */
function gated(response: NextResponse): NextResponse {
  for (const [name, value] of Object.entries(GATED_HEADERS)) response.headers.set(name, value);
  return response;
}

async function route(request: NextRequest, path: string): Promise<NextResponse> {
  const hiddenAgent = hiddenAgentRedirect(request);
  if (hiddenAgent) return NextResponse.redirect(hiddenAgent, 301);
  if (isListingDataPath(path)) {
    return (
      (await guardListingData(request, deps)) ??
      (await goneListing(request, path)) ??
      NextResponse.next()
    );
  }
  // The gone page: only for the 410 handler's own fetch, which carries the slug's token.
  if (path === GONE_VIEW_PATH || path.startsWith(`${GONE_VIEW_PATH}/`)) {
    return goneViewAllowed(request, path)
      ? NextResponse.next()
      : new NextResponse(null, { status: 404 });
  }
  // `next start` runs the proxy again on goneListing's rewrite, which carries the slug's token.
  if (path.startsWith(GONE_PATH)) {
    const token = request.headers.get(GONE_TOKEN_HEADER);
    return signedGonePath(GONE_PATH, path, token, env.BETTER_AUTH_SECRET)
      ? NextResponse.next()
      : new NextResponse(null, { status: 404 });
  }
  const account = ACCOUNT_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (!account || getSessionCookie(request)) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

/**
 * For a listing that's gone, a rewrite to the 410 handler (the rewrite itself stays a 200:
 * the handler sets the 410), or null to carry on to its page. For an old slug (no listing has
 * it; one listing's slug has its hash), one 301 to the stored slug, which answers for itself,
 * but never to a listing the public can't see (`findSlugByHash`): that old slug gets the 410.
 */
async function goneListing(request: NextRequest, path: string): Promise<NextResponse | null> {
  // Reads only: a form sent from a page opened before the listing left still goes through.
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  // One segment, and not percent-encoded: the page would decode it, so it may be a live listing.
  const slug = /^\/homes\/([^/%]+)$/.exec(path)?.[1];
  if (!slug || !parseGoneSlug(slug)) return null;
  try {
    const state = await listingSlugState(slug);
    if (state === "ok") return null;
    const stored = state === "missing" && slugHash(slug) ? await findSlugByHash(slug) : null;
    if (stored) {
      const url = new URL(`/homes/${stored}`, request.url);
      url.search = request.nextUrl.search;
      return NextResponse.redirect(url, 301);
    }
  } catch (e) {
    // Like the limiter, this must never take the site down.
    console.error("[proxy] gone-listing check failed; letting the request through", e);
    return null;
  }
  const headers = new Headers(request.headers);
  headers.set(GONE_TOKEN_HEADER, goneToken(slug, env.BETTER_AUTH_SECRET));
  return NextResponse.rewrite(new URL(`${GONE_PATH}/${slug}`, request.url), {
    headers: { "X-Robots-Tag": "noindex" },
    request: { headers },
  });
}

/** Whether a request for GONE_VIEW_PATH is the 410 handler's: one slug, and its token. */
function goneViewAllowed(request: NextRequest, path: string): boolean {
  const slug = path.slice(GONE_VIEW_PATH.length + 1);
  if (!slug || slug.includes("/")) return false;
  return validGoneToken(slug, request.headers.get(GONE_TOKEN_HEADER), env.BETTER_AUTH_SECRET);
}

export const config = {
  matcher: [
    /*
     * Everything (pages, route handlers, RSC fetches, server actions), except:
     * - _next/: Next's own files (static chunks and fonts, the image optimizer, dev HMR);
     * - public files that hold no listing data: the favicon and app icons (/icons), the MLS
     *   logos (/brand), the team photos (/team) and the MapLibre worker (/vendor).
     */
    "/((?!_next/|favicon\\.ico$|icon\\.svg$|icons/|brand/|team/|vendor/).*)",
  ],
};
