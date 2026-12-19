import { Map as MapIcon, Phone } from "lucide-react";
import type { Metadata } from "next";
import { cache } from "react";
import { AreaBreadcrumb } from "@/components/areas/area-breadcrumb";
import { telHref } from "@/components/content/contact";
import { ListingCard } from "@/components/listings/listing-card";
import { FacetJsonLd } from "@/components/seo/json-ld";
import { buttonClasses, LinkButton } from "@/components/ui/button";
import { Container, SectionHeading } from "@/components/ui/section";
import { areaHref } from "@/config/areas";
import { corridorAreas } from "@/config/corridor";
import { facetCopy } from "@/config/facet-copy";
import { facetAt, type Facet, type FeatureSlug } from "@/config/facets";
import { site } from "@/config/site";
import { db } from "@/db";
import { facetMetadata } from "@/lib/facets/metadata";
import { getFacetLinks } from "@/lib/facets/pages";
import { getFacetHomes } from "@/lib/facets/queries";
import { isFacetIndexable } from "@/lib/facets/state";
import { formatNumber } from "@/lib/format";
import { gamlsLastSyncedAt } from "@/lib/mls/last-updated";
import { searchHref, type SearchCriteria } from "@/lib/search/params";
import { LinkChips } from "./link-chips";

/** Once per request, for the metadata and the page. Keyed by path: `cache` compares arguments by identity. */
const loadHomes = cache((path: string) => getFacetHomes(facetAt(path)!));

/** Metadata for the facet's route; `facet` is undefined for a combination that has no page. */
export async function facetPageMetadata(
  facet: Facet | undefined,
  searchParams: Record<string, string | string[] | undefined>,
): Promise<Metadata> {
  if (!facet) return { title: "Page not found" };
  const { count } = await loadHomes(facet.path);
  return facetMetadata(facet, {
    indexable: await isFacetIndexable(facet.path, count),
    hasParams: Object.keys(searchParams).length > 0,
  });
}

const FEATURE_FILTERS: Record<FeatureSlug, Partial<SearchCriteria>> = {
  "primary-on-main": { primaryOnMain: true },
  "no-hoa": { hoa: "no" },
  "1-acre-plus": { minAcres: 1 },
  "5-acres-plus": { minAcres: 5 },
  "10-acres-plus": { minAcres: 10 },
};

/**
 * A facet page (src/config/facets.ts): the live count and answer, its notes, the newest
 * homes as listing cards, and links to related pages. All server-rendered.
 */
export async function FacetPage({ facet }: { facet: Facet }) {
  const copy = facetCopy(facet);
  const [{ count, homes }, updated, links] = await Promise.all([
    loadHomes(facet.path),
    gamlsLastSyncedAt(db),
    getFacetLinks(facet),
  ]);
  const place = placeOf(facet);

  return (
    <>
      <FacetJsonLd facet={facet} listings={homes} />

      <header className="border-b border-line bg-sunken/60">
        <Container className="pt-3 pb-14 sm:pt-5 sm:pb-16">
          {place ? (
            <AreaBreadcrumb areaName={place.name} href={areaHref(place)} current={copy.crumb} />
          ) : (
            <AreaBreadcrumb areaName={copy.crumb} />
          )}
          <h1 className="mt-6 max-w-4xl font-display-tight text-4xl leading-[1.05] font-normal text-ink sm:text-5xl lg:mt-8">
            {copy.h1(count)}
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-ink-soft">
            <PhoneText>{copy.answer(count, updated)}</PhoneText>
          </p>
          {copy.notes.map((note) => (
            <p
              key={note.id}
              className="mt-5 max-w-3xl rounded-2xl bg-brass-100 p-5 text-sm leading-relaxed text-ink-soft"
            >
              {note.text}
            </p>
          ))}
          <div className="mt-8">
            <a
              href={telHref(site.phone)}
              className={buttonClasses("primary", "lg", "w-full sm:w-auto")}
            >
              <Phone /> Call {site.phone}
            </a>
          </div>
        </Container>
      </header>

      <section className="py-14 sm:py-16">
        <Container>
          <SectionHeading
            title="Homes for sale"
            description={
              homes.length < count
                ? `Newest first · showing ${homes.length} of ${formatNumber(count)}`
                : homes.length
                  ? "Newest first"
                  : undefined
            }
            action={
              <LinkButton href={mapHref(facet)} variant="secondary">
                <MapIcon /> Search the map
              </LinkButton>
            }
          />
          {homes.length ? (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {homes.map((l, i) => (
                <ListingCard key={l.id} listing={l} priority={i < 4} />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center font-medium text-ink">
              Nothing for sale here right now.
            </p>
          )}
        </Container>
      </section>

      <Container className="pb-16 sm:pb-20">
        <div className="space-y-10 border-t border-line pt-10">
          <section aria-labelledby="about-heading" className="max-w-3xl">
            <h2
              id="about-heading"
              className="font-display-tight text-2xl font-medium text-ink sm:text-3xl"
            >
              {copy.about.heading}
            </h2>
            <p className="mt-4 leading-relaxed text-ink-soft">
              <PhoneText>{copy.about.body}</PhoneText>
            </p>
          </section>
          {place && (
            <LinkChips
              heading={`More ${place.slug === "lake-lanier" ? "on" : "in"} ${place.name}`}
              links={links.features}
            />
          )}
          <LinkChips heading="Area guides" links={links.guides} />
          <LinkChips heading="More high schools" links={links.schools} />
        </div>
      </Container>
    </>
  );
}

/** A feature page's guide; a school page covers the whole corridor. */
function placeOf(facet: Facet) {
  return facet.kind === "feature" ? corridorAreas.find((a) => a.slug === facet.place) : undefined;
}

/**
 * The closest map search, not always the same homes: a town's search has that town only (the
 * Braselton pages also list Hoschton), and a school's covers its whole counties, under the
 * feed's most common name for it.
 */
function mapHref(facet: Facet): string {
  return facet.kind === "school"
    ? searchHref({ high: facet.feedNames[0], counties: [...facet.counties] })
    : searchHref({ q: placeOf(facet)!.name, ...FEATURE_FILTERS[facet.feature] });
}

/** Copy with the firm's phone number as a link. */
function PhoneText({ children }: { children: string }) {
  return children.split(site.phone).flatMap((text, i) =>
    i === 0
      ? text
      : [
          <a
            key={i}
            href={telHref(site.phone)}
            className="font-medium whitespace-nowrap text-brand-700 hover:underline"
          >
            {site.phone}
          </a>,
          text,
        ],
  );
}
