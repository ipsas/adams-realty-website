import type { MetadataRoute } from "next";
import { DEMO_CONTENT_PATHS, demoDataMode } from "@/lib/demo-mode";
import { env } from "@/lib/env";
import { previewPassword } from "@/lib/preview-gate";

// Per request, so the preview gate (src/lib/preview-gate.ts) and demo-data mode
// (src/lib/demo-mode.ts) follow the running deployment's environment. No database.
export const dynamic = "force-dynamic";

const PRIVATE = ["/dashboard", "/api/", "/saved", "/account", "/sign-in", "/sign-up"];

/** Search results and re-sorted or later pages: endless noindex variants. Bare /homes doesn't match, so stays allowed. */
const SEARCH_VARIANTS = ["/homes?*", "/*?sort=*", "/*?page=*"];

/**
 * Search and AI crawlers named so there's no doubt they're welcome. A crawler follows only
 * the group that names it, not `*` too, so their group repeats the same rules.
 */
const WELCOME_BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "PerplexityBot",
  "Perplexity-User",
  "ClaudeBot",
  "Applebot",
  "DuckAssistBot",
];

export default function robots(): MetadataRoute.Robots {
  // Preview gate: the whole site is private until launch, so nothing is crawled, and no
  // sitemaps are listed (they answer 401 while gated).
  if (previewPassword()) return { rules: { userAgent: "*", disallow: "/" } };
  const base = env.NEXT_PUBLIC_SITE_URL;
  // Demo data: keep every crawler off the sample listings and the guides, places and agent
  // pages that show them; the sitemap leaves them out too.
  if (demoDataMode()) {
    return {
      rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE, ...DEMO_CONTENT_PATHS] },
      sitemap: `${base}/sitemap.xml`,
    };
  }
  const rules = { allow: "/", disallow: [...PRIVATE, ...SEARCH_VARIANTS] };
  return {
    rules: [
      { userAgent: WELCOME_BOTS, ...rules },
      { userAgent: "*", ...rules },
    ],
    // The index of every sitemap (src/lib/seo/sitemaps.ts).
    sitemap: `${base}/sitemap.xml`,
  };
}
