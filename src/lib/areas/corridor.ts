import { sql, type SQL } from "drizzle-orm";
import { normalizeAreaName } from "@/config/areas";
import {
  corridorAreas,
  namesUnpromotedPlace,
  UNPROMOTED_TOWNS,
  type CorridorSlug,
} from "@/config/corridor";
import { listings } from "@/db/schema";
import { isMarketState } from "@/lib/market-state";
import { areaCondition, areaMatchKeys, normalizeCounty } from "./match";

/**
 * Which corridor places (src/config/corridor.ts) a listing is in, in JS and SQL: the one
 * test for indexing a listing, its sitemap, IndexNow pings and the pages built per place.
 *
 * The rules are the guides' own (./match.ts): a town's name in the neighborhood, water body
 * or city; a lake's names in the neighborhood or water body; Hall County's county; each only
 * in the place's counties and in Georgia. One difference: a listing with no county is in no
 * corridor place, as nothing confirms which same-named town it is in, though a guide still shows it.
 */
export type CorridorListing = {
  state: string | null;
  county: string | null;
  city: string | null;
  neighborhood?: string | null;
  waterBodyName?: string | null;
};

const PLACES = corridorAreas.map((area) => {
  const keys = areaMatchKeys(area);
  return {
    slug: area.slug,
    wholeCounty: !!area.wholeCounty,
    names: new Set(keys.neighborhoods),
    cities: new Set(keys.cities),
    counties: new Set(area.counties.map(normalizeCounty)),
    condition: () => sql`(${listings.county} is not null and ${areaCondition(area)})`,
  };
});

/** Every corridor place the listing is in, in corridor order. Places overlap: a Gainesville lake home is in three. */
export function corridorPlaces(l: CorridorListing): CorridorSlug[] {
  if (!l.county || !isMarketState(l.state)) return [];
  const county = normalizeCounty(l.county);
  const name = normalizeAreaName(l.neighborhood ?? "");
  const water = normalizeAreaName(l.waterBodyName ?? "");
  const city = normalizeAreaName(l.city ?? "");
  return PLACES.filter(
    (p) =>
      p.counties.has(county) &&
      (p.wholeCounty || p.names.has(name) || p.names.has(water) || p.cities.has(city)),
  ).map((p) => p.slug);
}

export function inCorridorPlace(slug: CorridorSlug, l: CorridorListing): boolean {
  return corridorPlaces(l).includes(slug);
}

/** In any of the corridor places. */
export function isCorridorListing(l: CorridorListing): boolean {
  return corridorPlaces(l).length > 0;
}

/**
 * In Royston or Franklin County, or on a road or in a subdivision named for one. Its page stays
 * browsable but has no JSON-LD, which names neither anywhere on the site.
 */
export function isUnpromotedListing(
  l: Pick<CorridorListing, "county" | "city" | "neighborhood"> & { addressLine1: string },
): boolean {
  return (
    normalizeCounty(l.county ?? "") === "franklin" ||
    UNPROMOTED_TOWNS.includes(normalizeAreaName(l.city ?? "")) ||
    namesUnpromotedPlace(l.addressLine1) ||
    namesUnpromotedPlace(l.neighborhood ?? "")
  );
}

/** SQL twin of `inCorridorPlace`, for listing queries. */
export function corridorPlaceCondition(slug: CorridorSlug): SQL {
  return PLACES.find((p) => p.slug === slug)!.condition();
}

/** SQL twin of `isCorridorListing`. */
export function corridorCondition(): SQL {
  return sql`(${sql.join(
    PLACES.map((p) => p.condition()),
    sql` or `,
  )})`;
}
