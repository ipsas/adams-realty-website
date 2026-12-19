import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FacetPage, facetPageMetadata } from "@/components/facets/facet-page";
import { featureFacet } from "@/config/facets";

type Props = PageProps<"/areas/[slug]/[feature]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug, feature } = await params;
  return facetPageMetadata(featureFacet(slug, feature), await searchParams);
}

/** Homes for sale in one corridor place with one feature: "/areas/gainesville/no-hoa". */
export default async function FeaturePage({ params }: Props) {
  const { slug, feature } = await params;
  const facet = featureFacet(slug, feature);
  if (!facet) notFound();
  return <FacetPage facet={facet} />;
}
