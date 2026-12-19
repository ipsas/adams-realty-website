import { unstable_cache } from "next/cache";
import { cache } from "react";
import { areas as allAreas } from "@/config/areas";
import { corridorAreas } from "@/config/corridor";
import { getAreaStats, getCorridorTotals } from "@/lib/areas/queries";
import { emptyStats, type AreaStats, type AreaSummary } from "@/lib/areas/stats";
import { getFacetTotals, type FacetTotal } from "@/lib/facets/queries";
import { LISTINGS_CACHE_SECONDS, LISTINGS_TAG } from "./cache-tags";
import type { ListingCardData } from "./card";
import {
  getFeaturedListings,
  getMarketStats,
  getNewestListings,
  getPlacesIndex,
  getTopCities,
} from "./queries";

/**
 * Listing-derived data that changes only when listings do (a sync or a
 * dashboard edit), cached across requests in Next's data cache. This project
 * doesn't enable Cache Components, so it's `unstable_cache` with a tag (see
 * node_modules/next/dist/docs/01-app/02-guides/caching-without-cache-components.md):
 *
 * - the cron sync calls `revalidateTag(LISTINGS_TAG, "max")` after changes,
 * - dashboard listing and open-house actions call `updateTag(LISTINGS_TAG)`,
 * - everything also expires after LISTINGS_CACHE_SECONDS, because a CLI sync
 *   (the first statewide load) can't reach the running app's cache.
 *
 * The data cache stores JSON, so each entry is round-tripped through JSON on
 * every path and its Date fields revived. Outside production the cache is
 * skipped (still with the JSON round trip): `npm run db:reset` under a running
 * dev server would otherwise serve the old database's rows for 15 minutes.
 *
 * Entries outlive a deploy: give a query a new key when what it returns changes.
 */

const CACHE_ENABLED = process.env.NODE_ENV === "production";

function listingsCache<A extends Array<string | number>, R>(
  key: string,
  query: (...args: A) => Promise<R>,
  revive: (json: R) => R = (json) => json,
): (...args: A) => Promise<R> {
  const load = async (...args: A): Promise<R> => JSON.parse(JSON.stringify(await query(...args)));
  const cached = unstable_cache(load, [key], {
    tags: [LISTINGS_TAG],
    revalidate: LISTINGS_CACHE_SECONDS,
  });
  return async (...args: A) => revive(await (CACHE_ENABLED ? cached : load)(...args));
}

// Every Date-typed field, so JSON's strings become Dates again. The Record
// types fail to compile if a Date field is added without being listed here.
type DateKeys<T> = {
  [K in keyof T]-?: Extract<T[K], Date> extends never ? never : K;
}[keyof T];
const CARD_DATES: Record<DateKeys<ListingCardData>, true> = {
  nextOpenHouse: true,
  removedAt: true,
};
const STATS_DATES: Record<DateKeys<AreaStats>, true> = { lastUpdated: true };
const FACET_DATES: Record<DateKeys<FacetTotal>, true> = { lastModified: true };

function reviveDates<T extends object>(row: T, fields: object): T {
  const out = { ...row } as Record<string, unknown>;
  for (const f of Object.keys(fields)) {
    const v = out[f];
    if (typeof v === "string") out[f] = new Date(v);
  }
  return out as T;
}

const reviveCards = (rows: ListingCardData[]) => rows.map((r) => reviveDates(r, CARD_DATES));
const reviveStats = (stats: AreaStats) => reviveDates(stats, STATS_DATES);

/** Home page headline numbers. */
export const getCachedMarketStats = listingsCache("market-stats", () => getMarketStats());

const areaStatsBySlug = listingsCache(
  "corridor-summaries",
  async () => [...(await getAreaStats(corridorAreas))],
  (entries) => entries.map(([slug, stats]) => [slug, reviveStats(stats)] as [string, AreaStats]),
);

/** Home page featured homes. */
export const getCachedFeaturedListings = listingsCache(
  "featured-corridor-listings",
  (limit: number) => getFeaturedListings(limit),
  reviveCards,
);

/** Home page newest homes. */
export const getCachedNewestListings = listingsCache(
  "newest-corridor-listings",
  (limit: number) => getNewestListings(limit),
  reviveCards,
);

/** Cities with the most homes for sale (the footer's towns). */
export const getCachedTopCities = listingsCache("top-promoted-cities", (limit: number) =>
  getTopCities(limit),
);

/** Every city with homes for sale, by county (GA-A's "See all towns" index). */
export const getCachedPlacesIndex = listingsCache("places-index", () => getPlacesIndex());

/** Homes for sale and sales across the corridor, each counted once (/areas). */
export const getCachedCorridorTotals = listingsCache("corridor-totals", () => getCorridorTotals());

/** Every facet page's homes for sale, for the sitemaps and the links to those pages. */
export const getCachedFacetTotals = listingsCache(
  "facet-totals",
  () => getFacetTotals(),
  (totals) => totals.map((t) => reviveDates(t, FACET_DATES)),
);

/**
 * The corridor's guides with their live stats, in `CORRIDOR_SLUGS` order (/areas, its sitemap
 * and the home page's tiles). The guides overlap (Hall County holds all of Gainesville), so
 * each shows its first photo that no guide before it does.
 */
export async function getCachedCorridorSummaries(): Promise<AreaSummary[]> {
  const stats = new Map(await areaStatsBySlug());
  const shown = new Set<string>();
  return corridorAreas.map((area) => {
    const s = stats.get(area.slug) ?? emptyStats();
    const photo = s.photos.find((p) => !shown.has(p)) ?? s.photo;
    if (photo) shown.add(photo);
    return { area, stats: { ...s, photo } };
  });
}

const areaGuideStats = listingsCache(
  "area-guide-stats",
  async (slug: string) => {
    const area = allAreas.find((a) => a.slug === slug);
    return area ? ((await getAreaStats([area])).get(slug) ?? emptyStats()) : emptyStats();
  },
  reviveStats,
);

/**
 * One guide's header data; null for unknown slugs (the page 404s). React
 * `cache` also dedupes the call between generateMetadata and the page.
 */
export const getCachedAreaGuide = cache(async (slug: string) => {
  const area = allAreas.find((a) => a.slug === slug) ?? null;
  if (!area) return null;
  return { area, stats: await areaGuideStats(slug) };
});
