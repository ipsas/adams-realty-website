import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { parseGoneSlug } from "@/lib/listings/gone-slug";
import { GONE_TOKEN_HEADER, GONE_VIEW_PATH, goneToken } from "@/lib/listings/gone-token";

/**
 * The 410 for a gone listing's /homes/<slug> URL, which src/proxy.ts rewrites here (the only
 * way in). The page is src/app/(site)/listing-gone-view: this fetches it, signed with the
 * slug's token so the proxy lets it in, and serves its HTML unchanged with a 410. The 410
 * can't ride on the proxy's rewrite: Vercel answers a rewrite that carries one with its own
 * platform error page. One from a function goes through.
 *
 * HEAD runs this too (Next derives it from GET) and sends no body. If the page can't be had,
 * the answer is still a 410, empty: never a 5xx.
 */

/** What the page's render may read off the visitor's request (the preview gate and Vercel's
 * deployment protection go by the cookie or the bypass header). */
const FORWARDED = [
  "cookie",
  "accept-language",
  "user-agent",
  "x-forwarded-for",
  "x-vercel-protection-bypass",
];

const GONE_HEADERS = { "x-robots-tag": "noindex", "cache-control": "no-store" };

/** Past this the page is given up on, so a slow render still ends in a 410, not a timeout. */
const FETCH_TIMEOUT_MS = 10_000;

export async function GET(request: NextRequest, ctx: RouteContext<"/listing-gone/[slug]">) {
  const { slug } = await ctx.params;
  // The proxy only sends listing-shaped slugs; anything else isn't put in a URL.
  if (parseGoneSlug(slug)) {
    try {
      const page = await fetch(new URL(`${GONE_VIEW_PATH}/${slug}`, request.url), {
        headers: forwardedHeaders(request, slug),
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (page.ok) {
        return new Response(await page.arrayBuffer(), {
          status: 410,
          headers: { ...GONE_HEADERS, "content-type": "text/html; charset=utf-8" },
        });
      }
      await page.body?.cancel();
      console.error(`[listing-gone] the page answered ${page.status}; sending an empty 410`);
    } catch (e) {
      console.error("[listing-gone] couldn't fetch the page; sending an empty 410", e);
    }
  }
  return new Response(null, { status: 410, headers: GONE_HEADERS });
}

function forwardedHeaders(request: NextRequest, slug: string): Headers {
  const headers = new Headers();
  for (const name of FORWARDED) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set(GONE_TOKEN_HEADER, goneToken(slug, env.BETTER_AUTH_SECRET));
  return headers;
}
