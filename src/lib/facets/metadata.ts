import type { Metadata } from "next";
import { facetCopy } from "@/config/facet-copy";
import type { Facet } from "@/config/facets";
import { pageOpenGraph } from "@/lib/og";

/**
 * A facet page's metadata. The clean URL is always the canonical. It may be indexed only
 * while the page has enough homes (`indexable`), and never with a query string.
 */
export function facetMetadata(
  facet: Facet,
  { indexable, hasParams }: { indexable: boolean; hasParams: boolean },
): Metadata {
  const { title, description } = facetCopy(facet);
  return {
    // Absolute: the approved title already ends with the site's name.
    title: { absolute: title },
    description,
    alternates: { canonical: facet.path },
    openGraph: pageOpenGraph(facet.path),
    robots: indexable && !hasParams ? undefined : { index: false, follow: true },
  };
}
