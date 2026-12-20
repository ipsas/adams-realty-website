import { ArrowRight, Info, Map as MapIcon, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaAgents } from "@/components/areas/area-agents";
import { AreaBreadcrumb } from "@/components/areas/area-breadcrumb";
import { AreaCta } from "@/components/areas/area-cta";
import { AreaHomes } from "@/components/areas/area-homes";
import { HubLinks, HubNearby } from "@/components/areas/hub-links";
import { MarketSnapshot } from "@/components/areas/market-snapshot";
import { RecentSales } from "@/components/areas/recent-sales";
import { AnswerIntro } from "@/components/content/answer-intro";
import { CallBar, CallLink } from "@/components/content/call-link";
import { MlsCredit } from "@/components/content/mls-attribution";
import { OfficePhoneLink, SecondaryPhones } from "@/components/listings/listing-office-contact";
import { AreaJsonLd } from "@/components/seo/json-ld";
import { LinkButton } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { Container } from "@/components/ui/section";
import { areaHref, areaRegions, areas, countyLabel, type Area } from "@/config/areas";
import { isCorridorSlug } from "@/config/corridor";
import { hubCopy } from "@/config/hub-copy";
import { site } from "@/config/site";
import { db } from "@/db";
import { NEARBY_GUIDES_HEADING, nearbyAreas } from "@/lib/areas/nearby";
import { cn } from "@/lib/cn";
import {
  getAreaAgents,
  getAreaFeaturedListing,
  getAreaListingCount,
  getAreaListings,
  getAreaRecentSales,
} from "@/lib/areas/queries";
import {
  areaGrid,
  formatAsOf,
  metaDescription,
  placeName,
  leadPhotoFallback,
  regionLabel,
  SOLD_WINDOW_DAYS,
} from "@/lib/areas/stats";
import { getGuideLinks } from "@/lib/facets/pages";
import { formatPrice, formatStreet } from "@/lib/format";
import { getCachedAreaGuide } from "@/lib/listings/cached";
import type { CardRow } from "@/lib/listings/card";
import { firmListingPhones } from "@/lib/listings/firm-phones";
import { listingOfficeLabel } from "@/lib/listings/office-label";
import { gamlsLastSyncedAt } from "@/lib/mls/last-updated";
import { OG_DEFAULT_IMAGE } from "@/lib/og";
import { searchHref } from "@/lib/search/params";

export async function generateMetadata(props: PageProps<"/areas/[slug]">): Promise<Metadata> {
  const guide = await getCachedAreaGuide((await props.params).slug);
  if (!guide) return { title: "Area not found" };
  const { area, stats } = guide;
  // Only the corridor guides are indexed (src/config/corridor.ts); the rest stay browsable.
  const hub = isCorridorSlug(area.slug) ? hubCopy(area.slug) : null;
  const title = hub?.title ?? `${placeName(area)} homes for sale & area guide`;
  const description = hub?.description ?? metaDescription(area, stats);
  const url = areaHref(area);
  return {
    // A hub's approved title already ends with the site's name.
    title: hub ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      images: stats.photo ? [{ url: stats.photo }] : [OG_DEFAULT_IMAGE],
    },
    robots: hub ? undefined : { index: false, follow: true },
  };
}

/**
 * An area guide. The nine corridor hubs lead with the live count and its answer
 * (src/config/hub-copy.ts), link only indexed pages and show no past sales, as the site holds
 * only the firm's own.
 */
export default async function AreaGuidePage(props: PageProps<"/areas/[slug]">) {
  const guide = await getCachedAreaGuide((await props.params).slug);
  if (!guide) notFound();
  const { area, stats } = guide;
  const hubSlug = isCorridorSlug(area.slug) ? area.slug : null;
  const hub = hubSlug && hubCopy(hubSlug);
  const [newest, poolTotal, featured, sales, agents, facetLinks, updated] = await Promise.all([
    getAreaListings(area, 9),
    getAreaListingCount(area),
    getAreaFeaturedListing(area),
    hub ? [] : getAreaRecentSales(area, 4),
    getAreaAgents(area),
    hubSlug && getGuideLinks(hubSlug),
    hub && gamlsLastSyncedAt(db),
  ]);
  const { homes, total } = areaGrid(newest, featured, 8, poolTotal);
  const asOf = new Date();
  const mapHref = searchHref({ q: area.name });
  const soldHref = searchHref({ q: area.name, mode: "sold", soldWithinDays: SOLD_WINDOW_DAYS });
  const place = (
    <>
      <p className="mt-4 flex items-start gap-2 text-sm font-medium text-ink-soft">
        <MapPin className="mt-0.5 size-4 shrink-0 text-faint" />
        <span>
          {area.city === area.name ? "" : `${area.city} · `}
          {area.wholeCounty ? "Georgia" : `${countyLabel(area)}, Georgia`}
        </span>
      </p>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
        {area.firmIntro ? `${area.firmIntro} ${area.description}` : area.description}
      </p>
    </>
  );
  const localAgents = (
    <div className="min-w-0">
      <div className="mb-6">
        <h2 className="font-display-tight text-3xl font-medium text-ink">Local agents</h2>
        <p className="mt-1 text-sm text-muted">Adams agents who work in {area.name}</p>
      </div>
      <AreaAgents agents={agents} areaName={area.name} />
    </div>
  );

  return (
    <>
      {/* Only the indexed guides': no JSON-LD names Royston or Franklin County. */}
      {hub && <AreaJsonLd area={area} />}

      {/* Hero */}
      <header className="border-b border-line bg-sunken/60">
        <Container className="pt-3 pb-14 sm:pt-5 sm:pb-20">
          <AreaBreadcrumb areaName={area.name} />

          <div className="mt-6 grid grid-cols-1 items-center gap-10 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
            <div className="min-w-0">
              <p className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-brass-500 uppercase">
                <span className="h-px w-8 bg-brass-500" />
                {regionLabel(area.region)}
              </p>
              {hub ? (
                <AnswerIntro
                  h1={hub.h1(stats.forSale)}
                  answer={hub.answer(stats.forSale, updated)}
                  notes={hub.notes}
                />
              ) : (
                <>
                  <h1 className="font-display-tight text-5xl leading-[1.02] font-normal text-ink sm:text-6xl lg:text-7xl">
                    {area.name}
                  </h1>
                  {place}
                </>
              )}
              <div className="mt-8 flex flex-wrap gap-3">
                <CallLink position="hero" className="w-full sm:w-auto" />
                <LinkButton
                  href={mapHref}
                  size="lg"
                  variant="secondary"
                  className="w-full sm:w-auto"
                >
                  {stats.forSale
                    ? `See ${stats.forSale} ${stats.forSale === 1 ? "home" : "homes"} for sale`
                    : `Search homes in ${area.name}`}
                  <ArrowRight />
                </LinkButton>
                <LinkButton
                  href={hub ? hub.sell.href : "/sell#valuation"}
                  size="lg"
                  variant="ghost"
                  className="w-full sm:w-auto"
                >
                  What&apos;s my home worth?
                </LinkButton>
              </div>
              {hub && <div className="mt-10 border-t border-line pt-4">{place}</div>}
            </div>
            <FeaturedHome
              listing={featured}
              area={area}
              mapHref={mapHref}
              forSale={stats.forSale}
              salesShown={sales.length}
            />
          </div>
        </Container>
      </header>

      {/* Market snapshot */}
      <section aria-labelledby="market-heading" className="py-16 sm:py-20">
        <Container>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div>
              <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-brass-500 uppercase">
                Market snapshot
              </p>
              <h2
                id="market-heading"
                className="font-display-tight text-3xl font-medium text-ink sm:text-4xl"
              >
                The {area.name} market today
              </h2>
            </div>
            <p className="flex items-center gap-2 text-sm text-muted">
              <span aria-hidden className="size-2 rounded-full bg-status-active" />
              Live as of {formatAsOf(asOf)}
            </p>
          </div>
          <MarketSnapshot
            stats={stats}
            rentalsHref={searchHref({ q: area.name, mode: "rent" })}
            activeOnly={!!hub}
          />
          {hub?.county && (
            <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">
              {hub.county.snapshot}
            </p>
          )}
        </Container>
      </section>

      {/* Highlights */}
      <section
        aria-labelledby="highlights-heading"
        className="border-y border-line bg-surface py-16 sm:py-20"
      >
        <Container className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
          <div className="min-w-0">
            <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-brass-500 uppercase">
              Highlights
            </p>
            <h2
              id="highlights-heading"
              className="font-display-tight text-3xl font-medium text-ink sm:text-4xl"
            >
              Around {area.name}
            </h2>
            <ol className="mt-8 grid grid-cols-1 gap-x-10 sm:grid-cols-2">
              {area.highlights.map((h, i) => (
                <li key={h} className="flex gap-4 border-t border-line py-5">
                  <span
                    aria-hidden
                    className="font-display text-xl leading-7 text-brass-500 tabular"
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="leading-7 text-ink-soft">{h}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="space-y-4 lg:pt-12">
            {area.goodToKnow && (
              <div className="rounded-2xl bg-brass-100 p-6">
                <p className="flex items-center gap-2 text-sm font-semibold text-brass-700">
                  <Info className="size-4" /> Good to know
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">{area.goodToKnow}</p>
              </div>
            )}
            <Link
              href={mapHref}
              className="group flex items-center gap-4 rounded-2xl border border-line p-5 transition-shadow hover:shadow-card"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <MapIcon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink group-hover:text-brand-700">
                  Explore {area.name} on the map
                </span>
                <span className="block text-sm text-muted">
                  Filter by price, beds and more, and save the search
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </Container>
      </section>

      {/* Homes for sale */}
      <AreaHomes areaName={area.name} homes={homes} total={total} />
      {hub && facetLinks && <HubLinks areaName={area.name} copy={hub} links={facetLinks} />}

      {/* Recently sold (not on a hub) + local agents */}
      {hub ? (
        <section className="pb-16 sm:pb-20">
          <Container>{localAgents}</Container>
        </section>
      ) : (
        <section className="pb-16 sm:pb-20">
          <Container className="grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-16">
            <div id="recently-sold" className="min-w-0 scroll-mt-24">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display-tight text-3xl font-medium text-ink">
                    Recently sold
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Closed sales in the last 6 months, newest first
                  </p>
                </div>
                {sales.length > 0 && (
                  <Link
                    href={soldHref}
                    className="-my-2 flex h-10 items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                  >
                    All sold homes <ArrowRight className="size-4" />
                  </Link>
                )}
              </div>
              {sales.length ? (
                <RecentSales sales={sales} />
              ) : (
                <p className="rounded-2xl border border-dashed border-line-strong p-6 text-sm text-muted">
                  No closed sales in {area.name} in the last {SOLD_WINDOW_DAYS} days.
                </p>
              )}
            </div>
            {localAgents}
          </Container>
        </section>
      )}

      {/* CTA */}
      <section className="pb-8">
        <Container>
          <AreaCta areaName={area.name} sell={hub?.sell} />
        </Container>
      </section>

      {/* More guides + notes */}
      <Container className="py-16">
        <div className="grid grid-cols-1 gap-10 border-t border-line pt-10 lg:grid-cols-2 lg:gap-16">
          {hub ? <HubNearby copy={hub} /> : <MoreGuides area={area} />}
          <div className="space-y-2 text-xs leading-relaxed text-muted">
            <p>
              Market figures are calculated when this page loads, from listings on this site that
              match {area.name}. Asking-price, price-per-square-foot and days-on-market medians
              cover homes for sale now{hub ? "" : `; sales cover the last ${SOLD_WINDOW_DAYS} days`}
              . Figures from only a few homes can shift quickly.
            </p>
            <p>
              Area descriptions cover places and amenities, never the people who live there.{" "}
              <Link href="/fair-housing" className="underline hover:text-ink">
                Fair housing
              </Link>
            </p>
          </div>
        </div>
      </Container>

      {hub && <CallBar />}
    </>
  );
}

/** Links from a guide outside the corridor: the others in its region, then the nearest in any. */
function MoreGuides({ area }: { area: Area }) {
  const siblings = areas.filter((a) => a.region === area.region && a.slug !== area.slug);
  // A region of one links a few guides from every other region instead.
  const related = siblings.length
    ? siblings
    : areaRegions.flatMap((r) =>
        areas.filter((a) => a.region === r.id && a.slug !== area.slug).slice(0, 3),
      );
  const nearby = nearbyAreas(
    area,
    areas,
    related.map((a) => a.slug),
  );
  return (
    <div>
      <nav aria-labelledby="more-guides-heading">
        <h2
          id="more-guides-heading"
          className="text-xs font-semibold tracking-widest text-muted uppercase"
        >
          {siblings.length ? `More in ${regionLabel(area.region)}` : "More area guides"}
        </h2>
        <ul className="mt-4 flex flex-wrap gap-2">
          {related.map((a) => (
            <li key={a.slug}>
              <Link
                href={areaHref(a)}
                className="flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
              >
                {a.name}
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/areas"
              className="flex h-10 items-center gap-1 rounded-full px-3 text-sm font-medium text-brand-700 hover:underline"
            >
              All guides <ArrowRight className="size-4" />
            </Link>
          </li>
        </ul>
      </nav>
      {nearby.length > 0 && (
        <nav aria-labelledby="nearby-guides-heading" className="mt-8">
          <h2
            id="nearby-guides-heading"
            className="text-xs font-semibold tracking-widest text-muted uppercase"
          >
            {NEARBY_GUIDES_HEADING}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {nearby.map((a) => (
              <li key={a.slug}>
                <Link
                  href={areaHref(a)}
                  className="flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                >
                  {a.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/**
 * The guide's lead photo: a real home for sale here (never stock), linked and
 * attributed. With no home to show, its note matches the rest of the page.
 */
function FeaturedHome({
  listing,
  area,
  mapHref,
  forSale,
  salesShown,
}: {
  listing: CardRow | null;
  area: Area;
  mapHref: string;
  forSale: number;
  salesShown: number;
}) {
  const fallback = listing ? null : leadPhotoFallback(forSale, salesShown);
  const office = listing && listingOfficeLabel(listing, site);
  // Georgia law: the firm's own listing shows its office phone, a link. Its box then sits over
  // the Link instead of inside it (no nested <a>), letting other taps through to the Link.
  const firm = listing && office ? firmListingPhones(listing) : null;
  const card = listing && (
    <div
      className={cn(
        "absolute inset-x-3 bottom-3 flex items-center justify-between gap-4 rounded-2xl bg-surface/95 py-3 pr-4 pl-4 shadow-pop backdrop-blur sm:inset-x-4 sm:bottom-4",
        firm && "pointer-events-none",
      )}
    >
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-wide text-brass-700 uppercase">
          {listing.isFeatured ? "Featured home" : "For sale"} in {area.name}
        </p>
        <p className="truncate text-sm font-medium text-ink">{formatStreet(listing)}</p>
        {office && (
          <p className="text-sm break-words text-ink-soft">
            Listing by {office}
            {firm && (
              <>
                {" · "}
                <OfficePhoneLink phone={firm.office} className="pointer-events-auto" />
              </>
            )}
          </p>
        )}
        {firm && <SecondaryPhones phones={firm.secondary} className="pointer-events-auto w-fit" />}
        {listing.fromFeed && <MlsCredit className="mt-0.5 text-xs text-muted" />}
      </div>
      <p className="shrink-0 text-lg font-semibold text-ink tabular">
        {formatPrice(listing.listPrice)}
      </p>
    </div>
  );
  return (
    <div className="relative">
      <Link
        href={
          listing
            ? `/homes/${listing.slug}`
            : fallback?.target === "sales"
              ? "#recently-sold"
              : mapHref
        }
        // Its own name when the box is outside it.
        aria-label={
          firm && listing
            ? `${formatStreet(listing)}, ${formatPrice(listing.listPrice)}`
            : undefined
        }
        className="group relative isolate block aspect-[4/3] overflow-hidden rounded-[1.75rem] bg-brand-800 shadow-lift"
      >
        <Photo
          src={listing?.primaryPhotoUrl}
          alt={listing ? `${formatStreet(listing)}, a home for sale in ${area.name}` : ""}
          priority
          sizes="(min-width: 1024px) 45vw, 100vw"
          className="absolute inset-0 -z-10 size-full transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          fallbackClassName="from-brand-600 via-brand-700 to-brand-900 text-brand-500"
        />
        {listing ? (
          !firm && card
        ) : (
          <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-surface/95 px-4 py-3 text-sm text-ink-soft shadow-pop sm:inset-x-4 sm:bottom-4">
            {fallback?.text}
          </div>
        )}
      </Link>
      {firm && card}
    </div>
  );
}
