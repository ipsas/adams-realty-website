import { cache } from "react";
import type { CorridorSlug } from "@/config/corridor";
import { isCorridorSlug } from "@/config/corridor";
import { SELL_COPY_UPDATED } from "@/config/sell-copy";
import { latestLastmod, type AreaSummary, type Lastmod } from "@/lib/areas/stats";
import { getCachedCorridorSummaries } from "@/lib/listings/cached";

/**
 * The live figures behind the seller pages (/sell/{place}): the hub's homes for sale and their
 * median list price. The page, /sitemaps/sell.xml and /llms.txt all read them here, so they
 * always agree on which pages may be indexed.
 */

export type SellSnapshot = {
  slug: CorridorSlug;
  count: number;
  medianListPrice: number | null;
  /** Nothing for sale means no median to show: the page stays up, noindex and out of the sitemap. */
  indexable: boolean;
  lastModified: Lastmod | undefined;
};

export function sellSnapshot({ area, stats }: AreaSummary): SellSnapshot {
  if (!isCorridorSlug(area.slug)) throw new Error(`No seller page for "${area.slug}"`);
  const medianListPrice = (stats.forSale > 0 && stats.medianListPrice) || null;
  return {
    slug: area.slug,
    count: stats.forSale,
    medianListPrice,
    indexable: medianListPrice !== null,
    lastModified: latestLastmod([
      SELL_COPY_UPDATED,
      ...(stats.lastUpdated ? [stats.lastUpdated] : []),
    ]),
  };
}

/** All nine, in `CORRIDOR_SLUGS` order. Once per request, for a page's metadata and its body. */
export const getSellSnapshots = cache(async (): Promise<SellSnapshot[]> =>
  (await getCachedCorridorSummaries()).map(sellSnapshot),
);

export async function getSellSnapshot(slug: CorridorSlug): Promise<SellSnapshot> {
  return (await getSellSnapshots()).find((s) => s.slug === slug)!;
}
