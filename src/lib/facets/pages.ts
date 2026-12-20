import { areaHref } from "@/config/areas";
import { corridorAreas, type CorridorSlug } from "@/config/corridor";
import { facetCopy } from "@/config/facet-copy";
import { facets, type Facet } from "@/config/facets";
import type { PageRef } from "@/lib/json-ld";
import { getCachedFacetTotals } from "@/lib/listings/cached";
import { describeError } from "@/lib/mls/write-errors";
import { MIN_ACTIVE, nextIndexState } from "./hysteresis";
import type { FacetTotal } from "./queries";
import { readIndexStates } from "./state";

export type IndexedFacet = { facet: Facet } & Pick<FacetTotal, "lastModified" | "places">;

/**
 * The facet pages search engines may index now, in the allowlist's order. Only these are in
 * the sitemaps and linked from other pages.
 */
export async function getIndexedFacets(now: Date = new Date()): Promise<IndexedFacet[]> {
  const [totals, states] = await Promise.all([getCachedFacetTotals(), readIndexStates()]);
  const byPath = new Map(totals.map((t) => [t.path, t]));
  return facets.flatMap((facet) => {
    const total = byPath.get(facet.path);
    const state = nextIndexState(states?.get(facet.path) ?? null, total?.count ?? 0, now);
    if (!state.indexable) return [];
    return { facet, lastModified: total?.lastModified ?? null, places: total?.places ?? [] };
  });
}

export type PageLink = { href: string; label: string };

const link = ({ facet }: IndexedFacet): PageLink => ({
  href: facet.path,
  label: facetCopy(facet).label,
});

/**
 * The places whose guides link to the school: those with enough of its homes or, when none
 * has (a school in its 14 days below the minimum), any with one.
 */
function schoolPlaces({ facet, places }: IndexedFacet): CorridorSlug[] {
  if (facet.kind !== "school") return [];
  const enough = places.filter((p) => p.count >= MIN_ACTIVE);
  return (enough.length ? enough : places.filter((p) => p.count > 0)).map((p) => p.place);
}

/** Hall County's guide links every school with a home there, the most homes first. */
function hallCountySchools(indexed: readonly IndexedFacet[]): IndexedFacet[] {
  const homes = (i: IndexedFacet) => i.places.find((p) => p.place === "hall-county")?.count ?? 0;
  return indexed
    .filter((i) => i.facet.kind === "school" && homes(i) > 0)
    .sort((a, b) => homes(b) - homes(a));
}

/** What a guide links to: its place's feature pages, and the schools of homes in it. */
export function guideLinks(indexed: readonly IndexedFacet[], place: CorridorSlug) {
  const schools =
    place === "hall-county"
      ? hallCountySchools(indexed)
      : indexed.filter((i) => schoolPlaces(i).includes(place));
  return {
    features: indexed
      .filter(({ facet }) => facet.kind === "feature" && facet.place === place)
      .map(link),
    schools: schools.map(link),
  };
}

/**
 * What a facet page links to: for a feature, its place's other features; for a school, the
 * guides its homes are in and the other schools of homes there.
 */
export function facetLinks(indexed: readonly IndexedFacet[], facet: Facet) {
  const others = indexed.filter((i) => i.facet.path !== facet.path);
  if (facet.kind === "feature") {
    return { features: guideLinks(others, facet.place).features, guides: [], schools: [] };
  }
  const places = indexed.filter((i) => i.facet.path === facet.path).flatMap(schoolPlaces);
  return {
    features: [],
    guides: corridorAreas
      .filter((a) => places.includes(a.slug))
      .map((a): PageLink => ({ href: areaHref(a), label: a.name })),
    schools: others.filter((i) => schoolPlaces(i).some((p) => places.includes(p))).map(link),
  };
}

/** The indexed pages, for links only: none if they can't be loaded, so the page still shows. */
async function linkable(): Promise<IndexedFacet[]> {
  try {
    return await getIndexedFacets();
  } catch (err) {
    console.error(`[facets] couldn't load the links: ${describeError(err)}`);
    return [];
  }
}

/** The site's landing pages: the corridor's guides, then the facet pages in `indexed`. */
export function landingPages(indexed: readonly Pick<IndexedFacet, "facet">[]): PageRef[] {
  return [
    ...corridorAreas.map((a) => ({ path: areaHref(a), name: a.name })),
    ...indexed.map(({ facet }) => ({ path: facet.path, name: facetCopy(facet).name })),
  ];
}

/** The landing pages search engines may index now, for /homes's JSON-LD. */
export async function getLandingPages(): Promise<PageRef[]> {
  return landingPages(await linkable());
}

/** The paths of the facet pages search engines may index now; none if they can't be loaded. */
export async function getIndexedPaths(): Promise<ReadonlySet<string>> {
  return new Set((await linkable()).map((i) => i.facet.path));
}

export async function getGuideLinks(place: CorridorSlug) {
  return guideLinks(await linkable(), place);
}

export async function getFacetLinks(facet: Facet) {
  return facetLinks(await linkable(), facet);
}
