import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FacetPage, facetPageMetadata } from "@/components/facets/facet-page";
import { schoolFacet } from "@/config/facets";

type Props = PageProps<"/schools/[slug]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  return facetPageMetadata(schoolFacet((await params).slug), await searchParams);
}

/** The corridor's homes for sale zoned for one high school: "/schools/johnson-high-school". */
export default async function SchoolPage({ params }: Props) {
  const facet = schoolFacet((await params).slug);
  if (!facet) notFound();
  return <FacetPage facet={facet} />;
}
