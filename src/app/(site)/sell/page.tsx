import { ArrowRight, Camera, ChartNoAxesCombined, Handshake, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import { CallBar, CallLink } from "@/components/content/call-link";
import { SellJsonLd } from "@/components/seo/json-ld";
import { ValuationForm } from "@/components/sell/valuation-form";
import { LinkButton } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { Container } from "@/components/ui/section";
import { site } from "@/config/site";
import { sellPageTitle } from "@/lib/json-ld";
import { pageOpenGraph } from "@/lib/og";

export const metadata: Metadata = {
  title: sellPageTitle(),
  description: `Selling a home, land, farm or lake property around ${site.market.focus.city}? Start with a free, no-obligation valuation from a local ${site.name} agent.`,
  alternates: { canonical: "/sell" },
  openGraph: pageOpenGraph("/sell"),
};

const IMAGE =
  "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1600&q=80";

const STEPS = [
  {
    icon: ChartNoAxesCombined,
    title: "Price it right",
    body: "A walk-through and a pricing plan built from recent comparable sales nearby — not a zestimate.",
  },
  {
    icon: Camera,
    title: "Show it well",
    body: "Photos and a description that show buyers what matters — the house, the land, the water or the business location.",
  },
  {
    icon: Megaphone,
    title: "Reach buyers",
    body: `Listed on ${site.mls.name}, so it reaches buyers' agents and the home-search sites that show MLS listings — and featured here, where buyers don't see ads.`,
  },
  {
    icon: Handshake,
    title: "Negotiate to close",
    body: "Offer strategy, inspections, appraisal and closing — one agent keeps you posted at every step.",
  },
];

export default function SellPage() {
  return (
    <>
      <SellJsonLd />
      <section className="relative isolate overflow-hidden bg-brand-900">
        <Photo
          src={IMAGE}
          alt=""
          sizes="100vw"
          className="absolute inset-0 -z-20 size-full opacity-60"
          fallbackClassName="from-brand-800 to-brand-900 [&>svg]:hidden"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-brand-900 via-brand-900/85 to-brand-900/30" />
        <Container className="py-20 lg:py-28">
          <div className="max-w-2xl text-white">
            <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-brass-400 uppercase">
              Sell with Adams
            </p>
            <h1 className="font-display-tight text-5xl leading-[1.05] font-normal sm:text-6xl">
              Sell for more, <em className="text-brass-100">with less stress.</em>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/75">
              Houses in town, homes on {site.market.focus.lake}, acreage, farms and commercial
              property — with one local point of contact from list to close. Start with a free,
              no-obligation valuation.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <CallLink position="hero" variant="inverse" className="w-full sm:w-auto" />
              <LinkButton
                href="#valuation"
                size="lg"
                variant="ghost"
                className="w-full text-white hover:bg-white/10 hover:text-white sm:w-auto"
              >
                What&apos;s my home worth? <ArrowRight />
              </LinkButton>
            </div>
          </div>
        </Container>
      </section>

      <Container className="py-20">
        <h2 className="max-w-xl font-display-tight text-4xl font-normal text-ink">
          How we sell homes
        </h2>
        <ol className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                  <s.icon className="size-5" />
                </span>
                <span className="text-sm font-semibold text-faint">0{i + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-ink">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Container>

      <section id="valuation" className="scroll-mt-24 bg-brass-100 py-16 sm:py-20">
        <Container className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16">
          <div className="max-w-xl">
            <h2 className="font-display-tight text-4xl font-normal text-ink">
              What&apos;s my home worth?
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-ink-soft">
              Tell us about your home or land, and a local agent will prepare a personal valuation.
            </p>
          </div>
          <div className="rounded-3xl bg-surface p-6 shadow-pop sm:p-8">
            <ValuationForm />
          </div>
        </Container>
      </section>

      <CallBar />
    </>
  );
}
