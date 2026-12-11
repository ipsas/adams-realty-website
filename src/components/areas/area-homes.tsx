import { Map as MapIcon } from "lucide-react";
import { ListingCard } from "@/components/listings/listing-card";
import { LinkButton } from "@/components/ui/button";
import { Container, SectionHeading } from "@/components/ui/section";
import type { ListingCardData } from "@/lib/listings/card";
import { searchHref } from "@/lib/search/params";

/** "Homes for sale in Royston": the grid (`areaGrid`), on the guide and on a gone listing's page. */
export function AreaHomes({
  areaName,
  homes,
  total,
  className = "py-16 sm:py-20",
}: {
  areaName: string;
  homes: ListingCardData[];
  total: number;
  /** The section's padding: the guide's by default. */
  className?: string;
}) {
  const mapHref = searchHref({ q: areaName });
  return (
    <section className={className}>
      <Container>
        <SectionHeading
          eyebrow="For sale"
          title={`Homes for sale in ${areaName}`}
          description={
            homes.length
              ? homes.length < total
                ? `Newest first · showing ${homes.length} of ${total}`
                : "Newest first"
              : undefined
          }
          action={
            <LinkButton href={mapHref} variant="secondary">
              <MapIcon /> See all on the map
            </LinkButton>
          }
        />
        {homes.length ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {homes.map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
            <p className="font-medium text-ink">Nothing for sale in {areaName} right now.</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Homes here come and go quickly. Search the map to save a search, or ask one of our
              agents about homes that haven&apos;t hit the market yet.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <LinkButton href={mapHref}>Search the map</LinkButton>
              <LinkButton href="/contact" variant="secondary">
                Ask an agent
              </LinkButton>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
}
