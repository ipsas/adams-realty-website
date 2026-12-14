import type { Metadata } from "next";
import { metadata as notFoundMetadata, NotFoundMessage } from "@/app/not-found";
import { AreaBreadcrumb } from "@/components/areas/area-breadcrumb";
import { AreaHomes } from "@/components/areas/area-homes";
import { Container } from "@/components/ui/section";
import { findArea, type Area } from "@/config/areas";
import { townGuideHref } from "@/lib/areas/links";
import { getAreaFeaturedListing, getAreaListingCount, getAreaListings } from "@/lib/areas/queries";
import { areaGrid } from "@/lib/areas/stats";
import { parseGoneSlug } from "@/lib/listings/gone-slug";

export const metadata: Metadata = {
  ...notFoundMetadata,
  robots: { index: false, follow: true },
};

/**
 * What a gone listing's /homes/<slug> URL shows: the not-found message, and the town's homes
 * when it has an area guide. src/proxy.ts rewrites that URL to the 410 route handler
 * (src/app/listing-gone), which fetches this page and serves its HTML with the 410. The
 * proxy lets nothing else in here: the handler's fetch carries a token signing the slug.
 */
export default async function ListingGonePage(props: PageProps<"/listing-gone-view/[slug]">) {
  const area = findArea(parseGoneSlug((await props.params).slug)?.town);

  return (
    <>
      {area && (
        <Container className="pt-3 sm:pt-5">
          <AreaBreadcrumb areaName={area.name} href={townGuideHref(area.name)} />
        </Container>
      )}
      <div
        className={`flex flex-col items-center justify-center px-4 ${area ? "pt-24 pb-12" : "py-24"} text-center`}
      >
        <NotFoundMessage />
      </div>
      {area && <TownHomes area={area} />}
    </>
  );
}

/** The same grid as the area guide's. */
async function TownHomes({ area }: { area: Area }) {
  const [newest, poolTotal, featured] = await Promise.all([
    getAreaListings(area, 9),
    getAreaListingCount(area),
    getAreaFeaturedListing(area),
  ]);
  const { homes, total } = areaGrid(newest, featured, 8, poolTotal);
  return <AreaHomes areaName={area.name} homes={homes} total={total} className="pb-16 sm:pb-20" />;
}
