import { ArrowRight, Map as MapIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AreaCard } from "@/components/areas/area-card";
import { AreaSortNav } from "@/components/areas/area-sort-nav";
import { AreasCollectionJsonLd } from "@/components/seo/json-ld";
import { LinkButton } from "@/components/ui/button";
import { Container } from "@/components/ui/section";
import { corridorAreas } from "@/config/corridor";
import { site } from "@/config/site";
import {
  formatAsOf,
  groupByRegion,
  parseAreaSort,
  SOLD_WINDOW_DAYS,
  sortAreas,
  type AreaSummary,
} from "@/lib/areas/stats";
import { formatNumber } from "@/lib/format";
import { AREAS_PAGE_TITLE } from "@/lib/json-ld";
import { getCachedCorridorSummaries, getCachedCorridorTotals } from "@/lib/listings/cached";
import { pageOpenGraph } from "@/lib/og";

export const metadata: Metadata = {
  title: AREAS_PAGE_TITLE,
  description: `Guides to ${corridorAreas.length} places around Gainesville and Lake Lanier: median prices, days on market, recent sales, and the parks and landmarks of each.`,
  alternates: { canonical: "/areas" },
  openGraph: pageOpenGraph("/areas"),
};

export default async function AreasPage(props: PageProps<"/areas">) {
  const sort = parseAreaSort((await props.searchParams).sort);
  // Only the indexed guides (src/config/corridor.ts) are listed; the others stay reachable by URL.
  const [summaries, totals] = await Promise.all([
    getCachedCorridorSummaries(),
    getCachedCorridorTotals(),
  ]);
  const regions = groupByRegion(summaries);
  const asOf = new Date();

  return (
    <>
      {/* The guides in the default (region) view's order, whatever ?sort= shows. */}
      <AreasCollectionJsonLd
        areas={regions.flatMap(({ items }) =>
          items.map(({ area }) => ({ slug: area.slug, name: area.name })),
        )}
      />
      <header className="border-b border-line bg-sunken/60">
        <Container className="grid grid-cols-1 items-end gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-20">
          <div className="min-w-0">
            <p className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-brass-500 uppercase">
              <span className="h-px w-8 bg-brass-500" />
              Area guides
            </p>
            <h1 className="max-w-3xl font-display-tight text-4xl leading-[1.05] font-normal text-ink sm:text-5xl lg:text-6xl">
              Know the area <em className="text-brand-700">before you tour.</em>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
              Live numbers from the homes on the market today (asking prices, days on market, recent
              sales) alongside the lakes, parks and landmarks that define each place around{" "}
              {site.market.focus.city} and {site.market.focus.lake}.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/homes" variant="secondary">
                <MapIcon /> Search every home on the map
              </LinkButton>
            </div>
          </div>
          <div>
            <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
              {[
                ["Guides", formatNumber(summaries.length)],
                ["Homes for sale", formatNumber(totals.forSale)],
                ["Sold, 6 months", formatNumber(totals.sold)],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse bg-surface px-4 py-4 sm:px-5">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="text-2xl font-semibold text-ink tabular">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">Live as of {formatAsOf(asOf)}</p>
          </div>
        </Container>
      </header>

      <Container className="py-12 sm:py-16">
        <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {sort !== "region" && (
            // An h2 (styled as a note) so the flat list's card h3s sit under a heading.
            <h2 className="text-sm font-normal text-muted">
              {summaries.length} guides, sorted{" "}
              {sort === "homes"
                ? "by homes for sale"
                : sort === "name"
                  ? "A–Z"
                  : sort === "price-low"
                    ? "by median list price, lowest first"
                    : "by median list price, highest first"}
            </h2>
          )}
          <AreaSortNav current={sort} />
        </div>

        {sort === "region" ? (
          <div className="space-y-20">
            {regions.map(({ region, items }, gi) => (
              <section key={region.id} id={region.id} className="scroll-mt-24">
                <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b border-line pb-5">
                  <div className="max-w-2xl">
                    <h2 className="font-display-tight text-3xl font-medium text-ink sm:text-4xl">
                      {region.label}
                    </h2>
                    <p className="mt-2 text-muted">{region.blurb}</p>
                  </div>
                  {/* No homes count here: the guides overlap, so theirs don't add up. */}
                  <p className="text-sm text-muted tabular">
                    {items.length} {items.length === 1 ? "guide" : "guides"}
                  </p>
                </div>
                <AreaGrid items={items} priority={gi === 0} />
              </section>
            ))}
          </div>
        ) : (
          <AreaGrid items={sortAreas(summaries, sort)} priority />
        )}

        <aside className="mt-24 grid grid-cols-1 gap-8 rounded-3xl border border-line bg-surface p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">About these numbers</h2>
            <p>
              Figures are calculated when you load the page from the listings on this site. Asking
              prices, price per square foot and days on market cover homes for sale now; sales cover
              the last {SOLD_WINDOW_DAYS} days. Small areas can swing a lot from week to week, so
              each guide shows how many homes sit behind every number.
            </p>
            <p>
              Our guides describe places (lakes, parks, landmarks and historic downtowns), never the
              people who live there.{" "}
              <Link href="/fair-housing" className="font-medium text-brand-700 hover:underline">
                Our fair housing commitment
              </Link>
            </p>
          </div>
          <LinkButton href="/contact" variant="secondary" size="lg">
            Don&apos;t see your area? Ask us <ArrowRight />
          </LinkButton>
        </aside>
      </Container>
    </>
  );
}

function AreaGrid({ items, priority = false }: { items: AreaSummary[]; priority?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {items.map((s, i) => (
        <AreaCard key={s.area.slug} area={s.area} stats={s.stats} priority={priority && i < 5} />
      ))}
    </div>
  );
}
