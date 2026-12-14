import { isApiPath } from "@/lib/preview-gate";

/**
 * The production alias, adams-realty-website.vercel.app, serves the whole site with no
 * noindex: a duplicate of adamsrealtyga.com. `proxy.ts` runs this first and answers a 301 to
 * the same path and query there. Only that exact host (any case, any port): preview
 * deployments' own hosts and every other host get null.
 *
 * Only page loads (GET, HEAD), and never the API (/api, /api/…): Vercel Cron calls the
 * production deployment, and a 301 would turn a form post or server action into a GET.
 *
 * The host comes from the Host header (the URL's only when there is none), never from
 * X-Forwarded-Host. Database-free.
 */

const ALIAS_HOST = "adams-realty-website.vercel.app";
const CANONICAL_ORIGIN = "https://adamsrealtyga.com";

type AliasRequest = {
  method: string;
  url: string;
  headers: { get(name: string): string | null };
};

export function vercelAliasRedirect(request: AliasRequest): URL | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (isApiPath(url.pathname)) return null;
  const host = request.headers.get("host") || url.host;
  if (host.replace(/:\d*$/, "").toLowerCase() !== ALIAS_HOST) return null;
  // Set, not resolved against the origin: a path starting with "//" stays a path.
  const target = new URL(CANONICAL_ORIGIN);
  target.pathname = url.pathname;
  target.search = url.search;
  return target;
}
