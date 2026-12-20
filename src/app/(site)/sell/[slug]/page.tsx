import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerIntro, Note } from "@/components/content/answer-intro";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { CallBar, CallLink } from "@/components/content/call-link";
import { LinkChips } from "@/components/facets/link-chips";
import { ListingCard } from "@/components/listings/listing-card";
import { SellPlaceJsonLd } from "@/components/seo/json-ld";
import { Container, SectionHeading } from "@/components/ui/section";
import { corridorAreas, isCorridorSlug } from "@/config/corridor";
import {
  SELL_CTA,
  SELL_NEARBY_HEADING,
  SELL_SNAPSHOT_LABELS,
  SELL_STEPS,
  sellCopy,
} from "@/config/sell-copy";
import { db } from "@/db";
import { getAreaListings } from "@/lib/areas/queries";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";
import { sellPlaceCrumbs } from "@/lib/json-ld";
import { gamlsLastSyncedAt } from "@/lib/mls/last-updated";
import { pageOpenGraph } from "@/lib/og";
import { getSellSnapshot } from "@/lib/sell/snapshot";

export async function generateMetadata(props: PageProps<"/sell/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  if (!isCorridorSlug(slug)) return { title: "Page not found" };
  const copy = sellCopy(slug);
  const { indexable } = await getSellSnapshot(slug);
  return {
    // Absolute: the approved title already ends with the site's name.
    title: { absolute: copy.title },
    description: copy.description,
    alternates: { canonical: `/sell/${slug}` },
    openGraph: pageOpenGraph(`/sell/${slug}`),
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

/**
 * Selling in one of the corridor's nine places (src/config/sell-copy.ts): the live count and
 * median list price, the newest listings, and one call to action, the office's number. No form
 * and no past sales: the site holds only the firm's own.
 */
export default async function SellPlacePage(props: PageProps<"/sell/[slug]">) {
  const { slug } = await props.params;
  if (!isCorridorSlug(slug)) notFound();
  const area = corridorAreas.find((a) => a.slug === slug)!;
  const copy = sellCopy(slug);
  const path = `/sell/${slug}`;
  const [{ count, medianListPrice }, newest, updated] = await Promise.all([
    getSellSnapshot(slug),
    getAreaListings(area, 8),
    gamlsLastSyncedAt(db),
  ]);
  const figures = [
    { label: SELL_SNAPSHOT_LABELS.count, value: formatNumber(count) },
    ...(medianListPrice
      ? [{ label: SELL_SNAPSHOT_LABELS.medianListPrice, value: formatPrice(medianListPrice) }]
      : []),
    ...(updated ? [{ label: SELL_SNAPSHOT_LABELS.updated, value: formatDate(updated) }] : []),
  ];

  return (
    <>
      <SellPlaceJsonLd path={path} copy={copy} />

      <header className="border-b border-line bg-sunken/60">
        <Container className="pt-3 pb-14 sm:pt-5 sm:pb-16">
          <Breadcrumbs crumbs={sellPlaceCrumbs(path, copy)} />
          <AnswerIntro
            className="mt-6 lg:mt-8"
            h1={copy.h1}
            answer={copy.answer({ count, medianListPrice, updated })}
          />
          <div className="mt-8">
            <SellCta position="hero" />
          </div>
          {copy.notes.map((note) => (
            <Note key={note.id} className="mt-8">
              {note.text}
            </Note>
          ))}
        </Container>
      </header>

      <section className="py-14 sm:py-16">
        <Container>
          <SectionHeading title="Market snapshot" />
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:auto-cols-fr sm:grid-flow-col">
            {figures.map((f) => (
              <div key={f.label} className="flex flex-col bg-surface px-4 py-5 sm:px-6 sm:py-6">
                <dt className="text-sm font-medium text-ink-soft">{f.label}</dt>
                <dd className="order-first text-2xl font-semibold tracking-tight text-ink tabular sm:text-3xl">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      {newest.length > 0 && (
        <section className="pb-14 sm:pb-16">
          <Container>
            <SectionHeading title={copy.newest.heading} description={copy.newest.intro} />
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {newest.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          </Container>
        </section>
      )}

      <section className="border-y border-line bg-surface py-14 sm:py-16">
        <Container className="space-y-14">
          <div className="max-w-3xl">
            <h2 className="font-display-tight text-3xl font-medium text-ink sm:text-4xl">
              {copy.worth.heading}
            </h2>
            <p className="mt-4 leading-relaxed text-ink-soft">{copy.worth.body}</p>
          </div>
          <div>
            <h2 className="font-display-tight text-3xl font-medium text-ink sm:text-4xl">
              {SELL_STEPS.heading}
            </h2>
            <ol className="mt-8 grid grid-cols-1 gap-x-10 sm:grid-cols-2">
              {SELL_STEPS.steps.map((s, i) => (
                <li key={s.title} className="flex gap-4 border-t border-line py-5">
                  <span
                    aria-hidden
                    className="font-display text-xl leading-7 text-brass-500 tabular"
                  >
                    {i + 1}
                  </span>
                  <p className="leading-7 text-ink-soft">
                    <strong className="font-semibold text-ink">{s.title}</strong> {s.text}
                  </p>
                </li>
              ))}
            </ol>
            <p className="mt-6 max-w-3xl leading-relaxed text-ink-soft">{SELL_STEPS.end}</p>
            <div className="mt-8">
              <SellCta position="inline" />
            </div>
          </div>
        </Container>
      </section>

      <Container className="py-14 sm:py-16">
        <p className="mb-10 leading-relaxed text-ink-soft">
          Still shopping? See{" "}
          <Link href={copy.hub.href} className="font-medium text-brand-700 hover:underline">
            {copy.hub.label}
          </Link>
          .
        </p>
        <LinkChips heading={SELL_NEARBY_HEADING} links={copy.nearby} />
      </Container>

      <CallBar />
    </>
  );
}

/** The call to action is a sentence, so it wraps on a phone. */
function SellCta({ position }: { position: "hero" | "inline" }) {
  return (
    <CallLink
      position={position}
      className="h-auto min-h-12 w-full py-3 text-center whitespace-normal sm:w-auto"
    >
      <span>{SELL_CTA}</span>
    </CallLink>
  );
}
