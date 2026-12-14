import { Languages, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AgentsCollectionJsonLd } from "@/components/seo/json-ld";
import { Avatar } from "@/components/ui/avatar";
import { Container } from "@/components/ui/section";
import { site } from "@/config/site";
import { getAgents } from "@/lib/agents/queries";
import { demoDataMode } from "@/lib/demo-mode";
import { AGENTS_PAGE_TITLE } from "@/lib/json-ld";
import { pageOpenGraph } from "@/lib/og";

export const metadata: Metadata = {
  title: AGENTS_PAGE_TITLE,
  description: `Meet the real estate agents at ${site.legalName}, serving buyers and sellers across ${site.market.region}.`,
  alternates: { canonical: "/agents" },
  openGraph: pageOpenGraph("/agents"),
};

export default async function AgentsPage() {
  const agents = await getAgents();
  // On the demo site the counts would be of sample listings: they wait for the real feed.
  const showCounts = !demoDataMode();
  return (
    <Container className="py-14">
      <AgentsCollectionJsonLd agents={agents} />
      <div className="max-w-2xl">
        <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-brass-500 uppercase">
          Our team
        </p>
        <h1 className="font-display-tight text-5xl font-normal text-ink">
          Local agents, not call centers.
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted">
          {site.name} agents help people buy and sell homes, land, farms and lake property across{" "}
          {site.market.region}. When you reach out, you talk to one of them.
        </p>
      </div>
      {/* Two across on phones, like the about page, so a team without photos yet isn't a column
          of full-width initials; the whole team in one row on desktop. */}
      {/* A 2/3/5-column grid as flex-wrap, so a short last row sits centered. The +0.001px:
          Chrome computes a third of 100% a hair low and would drop 1/64px from each card. */}
      <div className="mt-12 flex flex-wrap justify-center gap-x-4 gap-y-10 sm:gap-x-6 sm:gap-y-12">
        {agents.map((a) => (
          <Link
            key={a.id}
            href={`/agents/${a.slug}`}
            className="group w-[calc((100%-1rem)/2)] min-w-0 sm:w-[calc((100%-3rem)/3+0.001px)] lg:w-[calc((100%-6rem)/5)]"
          >
            <div className="aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] bg-sunken">
              <Avatar
                src={a.photoUrl}
                name={a.name}
                className="size-full text-4xl transition-transform duration-700 group-hover:scale-105 sm:text-5xl"
              />
            </div>
            <p className="mt-4 text-lg font-semibold text-ink group-hover:text-brand-700">
              {a.name}
            </p>
            <p className="text-sm text-muted">{a.title}</p>
            <div className="mt-3 space-y-1 text-xs text-ink-soft">
              {a.serviceAreas.length > 0 && (
                <p className="flex items-start gap-1.5">
                  <MapPin className="mt-px size-3.5 shrink-0 text-faint" />
                  <span className="line-clamp-2">{a.serviceAreas.join(", ")}</span>
                </p>
              )}
              {a.languages.length > 1 && (
                <p className="flex items-start gap-1.5">
                  <Languages className="mt-px size-3.5 shrink-0 text-faint" />
                  <span className="line-clamp-2">{a.languages.join(", ")}</span>
                </p>
              )}
              {showCounts && a.activeListings > 0 && (
                <p className="font-medium text-brand-700">{a.activeListings} active listings</p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </Container>
  );
}
