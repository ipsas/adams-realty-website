import { areas, normalizeAreaName, type Area } from "@/config/areas";

/**
 * The corridor: the nine places the site asks search engines to index, the only list of
 * them. Only their /areas guides, and listings inside them (src/lib/areas/corridor.ts), are
 * indexable, in a sitemap and sent to IndexNow. Every other guide and listing still works
 * (HTTP 200) but is noindex,follow, and indexable pages don't link to the other guides.
 */
export const CORRIDOR_SLUGS = [
  "gainesville",
  "flowery-branch",
  "oakwood",
  "buford",
  "sugar-hill",
  "braselton",
  "dacula",
  "lake-lanier",
  "hall-county",
] as const;

export type CorridorSlug = (typeof CORRIDOR_SLUGS)[number];

const SLUGS: ReadonlySet<string> = new Set(CORRIDOR_SLUGS);

export function isCorridorSlug(slug: string): slug is CorridorSlug {
  return SLUGS.has(slug);
}

/** The corridor's guides, in `CORRIDOR_SLUGS` order. */
export const corridorAreas: (Area & { slug: CorridorSlug })[] = CORRIDOR_SLUGS.map((slug) => {
  const area = areas.find((a) => a.slug === slug);
  if (!area) throw new Error(`No area guide for the corridor place "${slug}"`);
  return { ...area, slug };
});

/**
 * Royston and the Franklin County towns, as normalized names. The footer's busiest cities
 * leave them out: only its office address names Royston.
 */
export const UNPROMOTED_TOWNS: string[] = areas
  .filter((a) => a.region === "franklin")
  .map((a) => normalizeAreaName(a.city));

/** Whether text names Royston or Franklin County, however worded ("the Franklin/Hart County line"). */
export function namesUnpromotedPlace(text: string): boolean {
  return /\broyston\b|\bfranklin\b[^.]{0,30}\b(county|counties|co)\b/i.test(text);
}

/**
 * An agent's service areas as their public profile shows them: without Royston and Franklin
 * County, however typed ("Royston, GA", "Franklin Co.").
 */
export function shownServiceAreas(names: string[]): string[] {
  return names.filter(
    (name) =>
      !/\b(royston|franklin)\b/i.test(name) && !UNPROMOTED_TOWNS.includes(normalizeAreaName(name)),
  );
}

/** The guide, if it is one an indexable page may link to. */
export function corridorGuide<T extends Pick<Area, "slug">>(area: T | null | undefined) {
  return area && isCorridorSlug(area.slug) ? area : undefined;
}
