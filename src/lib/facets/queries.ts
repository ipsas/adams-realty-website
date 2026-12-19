import { and, desc, eq, sql } from "drizzle-orm";
import { CORRIDOR_SLUGS, type CorridorSlug } from "@/config/corridor";
import { facetAt, FEATURE_SLUGS, schoolFacets, type Facet } from "@/config/facets";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { corridorCondition, corridorPlaceCondition } from "@/lib/areas/corridor";
import { textArray } from "@/lib/areas/match";
import { areaForSale, showcaseListing } from "@/lib/areas/showcase";
import { selectCards, withPhotos, type ListingCardData } from "@/lib/listings/card";
import { publicListing } from "@/lib/listings/visibility";
import { facetCondition, featureCondition, highSchoolSql, schoolKeys } from "./match";

/** Cards a page shows. There is no page 2: visitors go on to the map search. */
export const FACET_CARDS = 24;

/** The page's homes for sale: how many, and the newest. */
export async function getFacetHomes(
  facet: Facet,
): Promise<{ count: number; homes: ListingCardData[] }> {
  const where = facetCondition(facet);
  const [[total], rows] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(listings)
      .where(where),
    selectCards(db)
      .where(where)
      .orderBy(
        sql`${listings.listDate} desc nulls last`,
        desc(listings.listPrice),
        desc(listings.id),
      )
      .limit(FACET_CARDS),
  ]);
  return { count: total?.n ?? 0, homes: await withPhotos(db, rows) };
}

export type FacetTotal = {
  path: string;
  /** Homes for sale on the page. */
  count: number;
  /** When a listing that is or was for sale on the page last changed; null with none. */
  lastModified: Date | null;
  /** For a school: its homes for sale in each place, for the links between it and the guides. */
  places: { place: CorridorSlug; count: number }[];
};

type TotalRow = {
  kind: "feature" | "school";
  place: CorridorSlug | null;
  key: string;
  count: number;
  modified: Date | string | null;
};

/**
 * Every facet page's count, in one pass over the corridor's sale listings. A page with no
 * listings at all is left out. Homes under contract don't count but still date the page:
 * one going under contract changed it.
 */
export async function getFacetTotals(): Promise<FacetTotal[]> {
  const pathOfSchool = new Map(
    schoolFacets.flatMap((s) => schoolKeys(s).map((key) => [key, s.path] as const)),
  );
  const tags = (rows: ReturnType<typeof sql>[]) =>
    sql`array_remove(array[${sql.join(rows, sql`, `)}]::text[], null)`;
  const { rows } = await db.execute<TotalRow>(sql`
    with homes as materialized (
      select
        ${areaForSale()} as live,
        coalesce(${listings.sourceModifiedAt}, ${listings.updatedAt}) as modified,
        ${highSchoolSql()} as school,
        ${tags(
          CORRIDOR_SLUGS.map(
            (slug) => sql`case when ${corridorPlaceCondition(slug)} then ${slug}::text end`,
          ),
        )} as places,
        ${tags(
          FEATURE_SLUGS.map(
            (slug) => sql`case when ${featureCondition(slug)} then ${slug}::text end`,
          ),
        )} as features
      from ${listings}
      where ${and(
        publicListing(),
        eq(listings.transactionType, "sale"),
        showcaseListing(),
        corridorCondition(),
      )}
    ),
    schools as (
      select * from homes where school = any(${textArray([...pathOfSchool.keys()])})
    )
    select 'feature' as kind, place, feature as key,
      count(*) filter (where live)::int as count, max(modified) as modified
    from homes, unnest(places) as place, unnest(features) as feature
    group by place, feature
    union all
    select 'school', null, school, count(*) filter (where live)::int, max(modified)
    from schools group by school
    union all
    select 'school', place, school, count(*) filter (where live)::int, null
    from schools, unnest(places) as place group by place, school
  `);

  const totals = new Map<string, FacetTotal>();
  for (const r of rows) {
    const path = r.kind === "school" ? pathOfSchool.get(r.key)! : `/areas/${r.place}/${r.key}`;
    if (!facetAt(path)) continue;
    const total = totals.get(path) ?? { path, count: 0, lastModified: null, places: [] };
    totals.set(path, total);
    // A school's rows add up: a listing has one high school, so it is under one feed value.
    if (r.kind === "school" && r.place) {
      const at = total.places.find((p) => p.place === r.place);
      if (at) at.count += r.count;
      else total.places.push({ place: r.place, count: r.count });
      continue;
    }
    total.count += r.count;
    const modified = r.modified ? new Date(r.modified) : null;
    if (modified && (!total.lastModified || modified > total.lastModified)) {
      total.lastModified = modified;
    }
  }
  return [...totals.values()];
}
