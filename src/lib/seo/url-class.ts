/**
 * What kind of page a path is, for the tap counts (src/lib/telemetry) and the crawler report
 * (./crawler-log-parser.ts). By the path's shape alone, with no list of real pages, so the
 * browser can load it; a path with no page still gets the class of the pages it imitates.
 */
export type UrlClass =
  | "home"
  | "hub"
  | "facet_feature"
  | "facet_school"
  | "listing"
  | "seller"
  | "search"
  | "guide"
  | "contact"
  | "about"
  | "agents"
  | "sitemap"
  | "robots"
  | "other";

const RULES: readonly [RegExp, UrlClass][] = [
  [/^\/$/, "home"],
  [/^\/(sitemap\.xml|sitemaps\/.+|homes\/sitemap\/[^/]+\.xml|areas\/sitemap\.xml)$/, "sitemap"],
  [/^\/homes$/, "search"],
  [/^\/homes\/[^/]+$/, "listing"],
  [/^\/areas(\/[^/]+)?$/, "hub"],
  [/^\/areas\/[^/]+\/[^/]+$/, "facet_feature"],
  [/^\/schools\/[^/]+$/, "facet_school"],
  [/^\/sell(\/|$)/, "seller"],
  [/^\/guides(\/|$)/, "guide"],
  [/^\/agents(\/[^/]+)?$/, "agents"],
  [/^\/contact$/, "contact"],
  [/^\/about$/, "about"],
  [/^\/robots\.txt$/, "robots"],
];

/** The class of a path such as "/areas/buford/no-hoa" (no origin; a query or hash is ignored). */
export function urlClass(path: string): UrlClass {
  let clean = path.replace(/[?#].*$/, "");
  // Not a regex: one like /\/+$/ is slow on a path of thousands of slashes, and robots choose paths.
  while (clean.length > 1 && clean.endsWith("/")) clean = clean.slice(0, -1);
  return RULES.find(([re]) => re.test(clean))?.[1] ?? "other";
}
