import { normalizeAreaName } from "@/config/areas";
import { CORRIDOR_SLUGS, type CorridorSlug } from "@/config/corridor";

/**
 * The facet pages: live lists of the corridor's homes for sale by one feature in one place
 * (/areas/{place}/{feature}) or by high school (/schools/{school}). This is the whole
 * allowlist (Step 1 audit §5, 36 + 23 pages): any other combination is a 404.
 *
 * What each page lists is src/lib/facets/match.ts, its words src/config/facet-copy.ts, and
 * whether search engines may index it right now src/lib/facets/state.ts.
 */

export const FEATURE_SLUGS = [
  "primary-on-main",
  "no-hoa",
  "1-acre-plus",
  "5-acres-plus",
  "10-acres-plus",
] as const;
export type FeatureSlug = (typeof FEATURE_SLUGS)[number];

/** The places each feature has a page for: those with enough homes when the list was approved. */
const FEATURE_PLACES: Record<FeatureSlug, readonly CorridorSlug[]> = {
  "primary-on-main": CORRIDOR_SLUGS,
  "no-hoa": CORRIDOR_SLUGS,
  "1-acre-plus": CORRIDOR_SLUGS,
  "5-acres-plus": CORRIDOR_SLUGS.filter((place) => place !== "sugar-hill"),
  "10-acres-plus": ["hall-county"],
};

export type FeatureFacet = {
  kind: "feature";
  /** The page's path, with no trailing slash: its canonical URL and its key in facet_index_state. */
  path: string;
  place: CorridorSlug;
  feature: FeatureSlug;
};

export type SchoolFacet = {
  kind: "school";
  path: string;
  slug: string;
  /** "Johnson High School". */
  name: string;
  /** Georgia MLS's high school values that mean this school, the most common first. */
  feedNames: readonly string[];
  /** Where its homes are, for the link to the map search: other counties have a Johnson too. */
  counties: readonly string[];
};

export type Facet = FeatureFacet | SchoolFacet;

export const featureFacets: readonly FeatureFacet[] = FEATURE_SLUGS.flatMap((feature) =>
  FEATURE_PLACES[feature].map((place) => ({
    kind: "feature" as const,
    path: `/areas/${place}/${feature}`,
    place,
    feature,
  })),
);

/** Each school's most common feed value, its counties, and any other feed value for it. */
const SCHOOLS: [feedName: string, counties: string[], otherFeedNames?: string[]][] = [
  // The feed has both, only on Jackson County listings with the same middle schools: one school.
  ["Jackson County", ["Jackson"], ["Jackson"]],
  ["Gainesville", ["Hall"]],
  ["Chestatee", ["Hall"]],
  ["West Hall", ["Hall"]],
  ["Mill Creek", ["Gwinnett"]],
  ["Lanier", ["Gwinnett"]],
  ["North Hall", ["Hall"]],
  ["Seckinger", ["Gwinnett"]],
  ["Cherokee Bluff", ["Hall"]],
  ["Flowery Branch", ["Hall"]],
  ["East Hall", ["Hall"]],
  ["Buford", ["Gwinnett", "Hall"]],
  ["Dacula", ["Gwinnett"]],
  ["Archer", ["Gwinnett"]],
  ["Johnson", ["Hall"]],
  ["East Forsyth", ["Forsyth"]],
  ["Mountain View", ["Gwinnett"]],
  ["North Gwinnett", ["Gwinnett"]],
  ["Winder Barrow", ["Barrow"]],
  ["Forsyth Central", ["Forsyth"]],
  ["Dawson", ["Dawson"]],
  ["North Forsyth", ["Forsyth"]],
  ["South Forsyth", ["Forsyth"]],
];

export const schoolFacets: readonly SchoolFacet[] = SCHOOLS.map(([feedName, counties, others]) => {
  const slug = `${normalizeAreaName(feedName).replaceAll(" ", "-")}-high-school`;
  return {
    kind: "school",
    path: `/schools/${slug}`,
    slug,
    name: `${feedName} High School`,
    feedNames: [feedName, ...(others ?? [])],
    counties,
  };
});

/** Every facet page there is. */
export const facets: readonly Facet[] = [...featureFacets, ...schoolFacets];

const BY_PATH = new Map(facets.map((facet) => [facet.path, facet]));

/** The page at `path` ("/areas/buford/no-hoa"), or undefined when there isn't one. */
export function facetAt(path: string): Facet | undefined {
  return BY_PATH.get(path);
}

export function featureFacet(place: string, feature: string): FeatureFacet | undefined {
  const facet = facetAt(`/areas/${place}/${feature}`);
  return facet?.kind === "feature" ? facet : undefined;
}

export function schoolFacet(slug: string): SchoolFacet | undefined {
  const facet = facetAt(`/schools/${slug}`);
  return facet?.kind === "school" ? facet : undefined;
}
