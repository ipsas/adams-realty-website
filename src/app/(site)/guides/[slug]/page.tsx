import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AnswerIntro, Note, PhoneText } from "@/components/content/answer-intro";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { CallBar, CallLink } from "@/components/content/call-link";
import { LegalLayout, LegalSection } from "@/components/content/legal";
import { LinkChips } from "@/components/facets/link-chips";
import { GuideBlocks } from "@/components/guides/guide-blocks";
import { GuideJsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/section";
import { findGuide, guides } from "@/config/guides";
import { getGuide } from "@/lib/guides/pages";
import { guideDescription, guideHref } from "@/lib/guides/resolve";
import { buyerGuideCrumbs } from "@/lib/json-ld";
import { pageOpenGraph } from "@/lib/og";

export async function generateMetadata(props: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const guide = findGuide((await props.params).slug);
  if (!guide) return { title: "Guide not found" };
  return {
    // Absolute: the approved titles fill the space themselves.
    title: { absolute: guide.title },
    description: guideDescription(guide),
    alternates: { canonical: guideHref(guide) },
    openGraph: pageOpenGraph(guideHref(guide)),
  };
}

/** A section's id, from its heading: "What is an HOA?" → "what-is-an-hoa". */
const sectionId = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A buyer guide (src/config/guides.ts): its answer, questions and notes, all server-rendered. */
export default async function BuyerGuidePage(props: PageProps<"/guides/[slug]">) {
  const guide = await getGuide((await props.params).slug);
  if (!guide) notFound();
  return (
    <>
      <GuideJsonLd guide={guide} />

      <header className="border-b border-line bg-sunken/60">
        <Container className="pt-3 pb-14 sm:pt-5 sm:pb-16">
          <Breadcrumbs crumbs={buyerGuideCrumbs(guide)} />
          <AnswerIntro className="mt-6 lg:mt-8" h1={guide.h1} answer={guide.answer} />
          {guide.intro && (
            <p className="mt-4 max-w-3xl leading-relaxed text-ink-soft">{guide.intro}</p>
          )}
          <div className="mt-8">
            <CallLink position="hero" className="w-full sm:w-auto" />
          </div>
        </Container>
      </header>

      <LegalLayout
        toc={guide.sections.map((s) => ({ id: sectionId(s.heading), title: s.heading }))}
      >
        {guide.sections.map((s) => (
          <LegalSection key={s.heading} id={sectionId(s.heading)} title={s.heading}>
            <GuideBlocks blocks={s.blocks} />
          </LegalSection>
        ))}
        {guide.notes.length > 0 && (
          <div className="space-y-5">
            {guide.notes.map((note) => (
              <Note key={note.id}>{note.text}</Note>
            ))}
          </div>
        )}
        <section aria-labelledby="guide-cta-heading">
          <h2
            id="guide-cta-heading"
            className="font-display-tight text-2xl font-medium text-ink sm:text-[1.75rem]"
          >
            {guide.cta.heading}
          </h2>
          <p className="mt-4 leading-relaxed text-ink-soft">
            <PhoneText>{guide.cta.body}</PhoneText>
          </p>
          <div className="mt-6">
            <CallLink position="inline" className="w-full sm:w-auto" />
          </div>
        </section>
        <LinkChips
          heading="More guides"
          links={guides
            .filter((g) => g.slug !== guide.slug)
            .map((g) => ({ href: guideHref(g), label: g.crumb }))}
        />
      </LegalLayout>

      <CallBar />
    </>
  );
}
