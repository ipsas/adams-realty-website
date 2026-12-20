import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AnswerIntro } from "@/components/content/answer-intro";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { CallBar, CallLink } from "@/components/content/call-link";
import { GuidesCollectionJsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/section";
import { guides, guidesIndex } from "@/config/guides";
import { guideHref } from "@/lib/guides/resolve";
import { GUIDES_INDEX_CRUMBS } from "@/lib/json-ld";
import { pageOpenGraph } from "@/lib/og";

export const metadata: Metadata = {
  title: { absolute: guidesIndex.title },
  description: guidesIndex.description,
  alternates: { canonical: "/guides" },
  openGraph: pageOpenGraph("/guides"),
};

/** The six buyer guides. */
export default function GuidesPage() {
  return (
    <>
      <GuidesCollectionJsonLd name={guidesIndex.h1} guides={guides} />

      <header className="border-b border-line bg-sunken/60">
        <Container className="pt-3 pb-14 sm:pt-5 sm:pb-16">
          <Breadcrumbs crumbs={GUIDES_INDEX_CRUMBS} />
          <AnswerIntro className="mt-6 lg:mt-8" h1={guidesIndex.h1} answer={guidesIndex.answer} />
          <div className="mt-8">
            <CallLink position="hero" className="w-full sm:w-auto" />
          </div>
        </Container>
      </header>

      <Container className="py-14 sm:py-16">
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link
                href={guideHref(g)}
                className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-6 transition-shadow hover:shadow-card"
              >
                <h2 className="font-display-tight text-2xl font-medium text-ink group-hover:text-brand-700">
                  {g.h1}
                </h2>
                <p className="mt-3 leading-relaxed text-ink-soft">{g.summary}</p>
                <span className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-medium text-brand-700">
                  Read the guide{" "}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>

      <CallBar />
    </>
  );
}
