import { and, eq, gte, sql, type SQL } from "drizzle-orm";
import { normalizeAreaName } from "@/config/areas";
import type { Facet, FeatureSlug, SchoolFacet } from "@/config/facets";
import { listings } from "@/db/schema";
import { corridorCondition, corridorPlaceCondition } from "@/lib/areas/corridor";
import { normalizedSql, textArray } from "@/lib/areas/match";
import { areaForSale } from "@/lib/areas/showcase";
import { SQFT_PER_ACRE } from "@/lib/listings/land";
import { publicListing } from "@/lib/listings/visibility";

/**
 * Which listings a facet page shows: the guides' homes for sale (`areaForSale`) in the
 * page's place, or anywhere in the corridor for a school, that the feed says have the
 * feature. A blank field is unknown, so it never matches.
 */

/** The audit's exact floors. Unlike the search filter, no ceiling drops implausibly large lots. */
const minAcres = (acres: number) => gte(listings.lotSizeSqft, acres * SQFT_PER_ACRE);

const FEATURES: Record<FeatureSlug, () => SQL> = {
  "primary-on-main": () => eq(listings.primaryBedroomOnMain, true),
  "no-hoa": () => eq(listings.associationYN, false),
  "1-acre-plus": () => minAcres(1),
  "5-acres-plus": () => minAcres(5),
  "10-acres-plus": () => minAcres(10),
};

export function featureCondition(feature: FeatureSlug): SQL {
  // Never null, so it can also be a column (the counts query).
  return sql`coalesce(${FEATURES[feature]()}, false)`;
}

/** The listing's high school as compared here; null when the feed has none. */
export function highSchoolSql(): SQL {
  return normalizedSql(sql`${listings.schools}->>'high'`);
}

/** The school's feed values as `highSchoolSql` returns them. */
export function schoolKeys(facet: Pick<SchoolFacet, "feedNames">): string[] {
  return facet.feedNames.map(normalizeAreaName);
}

/** The homes for sale on the page. */
export function facetCondition(facet: Facet): SQL {
  const matches =
    facet.kind === "feature"
      ? [corridorPlaceCondition(facet.place), FEATURES[facet.feature]()]
      : [corridorCondition(), sql`${highSchoolSql()} = any(${textArray(schoolKeys(facet))})`];
  return and(publicListing(), areaForSale(), ...matches)!;
}
