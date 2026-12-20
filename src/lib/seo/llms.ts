import { type CorridorSlug, corridorAreas } from "@/config/corridor";
import { CALL, facetCopy, SCHOOL_ZONE_NOTE } from "@/config/facet-copy";
import { guides, guidesIndex } from "@/config/guides";
import { hubCopy, hubLink } from "@/config/hub-copy";
import { SELL_STEPS, sellCopy } from "@/config/sell-copy";
import { site } from "@/config/site";
import { demoDataMode } from "@/lib/demo-mode";
import type { IndexedFacet } from "@/lib/facets/pages";
import { guideDescription, guideHref } from "@/lib/guides/resolve";
import { mlsDisclaimer } from "@/lib/mls-copyright";
import type { SellSnapshot } from "@/lib/sell/snapshot";
import { INDEXNOW_ORIGIN } from "./indexnow";
import { loadOrNull } from "./load";

/**
 * /llms.txt (a short index for AI assistants, llmstxt.org) and /llms-full.txt (the same pages
 * with their answers). Both are built from the corridor allowlist and list only pages search
 * engines may index, always at the live site's address. Neither names the office's town or
 * county: the text comes from the approved copy, never from a listing.
 *
 * Loads without a database, which is imported only when needed. If it can't be reached, the
 * hubs, guides and /sell are still listed, without live figures, and `complete` is false.
 */

export type LlmsFile = { text: string; complete: boolean };

type Data = {
  /** Null when the database couldn't be reached. */
  facets: IndexedFacet[] | null;
  sellers: SellSnapshot[] | null;
  /** The last feed refresh. */
  updated: Date | null;
  complete: boolean;
  /** Demo data: the pages that show sample listings are left out. */
  demo: boolean;
};

async function loadData(): Promise<Data> {
  if (demoDataMode()) {
    return { facets: null, sellers: null, updated: null, complete: true, demo: true };
  }
  const [facets, sellers, refreshed] = await Promise.all([
    loadOrNull("llms.txt: the facet pages", async () => {
      const { getIndexedFacets } = await import("@/lib/facets/pages");
      return getIndexedFacets();
    }),
    loadOrNull("llms.txt: the places' figures", async () => {
      const { getSellSnapshots } = await import("@/lib/sell/snapshot");
      return getSellSnapshots();
    }),
    loadOrNull("llms.txt: the last refresh", async () => {
      const [{ db }, { gamlsLastSyncedAt }] = await Promise.all([
        import("@/db"),
        import("@/lib/mls/last-updated"),
      ]);
      return { at: await gamlsLastSyncedAt(db) };
    }),
  ]);
  return {
    facets,
    sellers,
    updated: refreshed?.at ?? null,
    complete: facets !== null && sellers !== null && refreshed !== null,
    demo: false,
  };
}

type Page = { path: string; name: string; about?: string };
type Section = { heading: string; pages: Page[] };

const absolute = (path: string) => `${INDEXNOW_ORIGIN}${path}`;
/** A meta description without the call line that ends it: the number is at the top of the file. */
const withoutCall = (description: string) => description.replace(` ${CALL}`, "");

const PLACES = corridorAreas.map((a) => a.name);
const PLACE_LIST = `${PLACES.slice(0, -1).join(", ")} and ${PLACES.at(-1)}`;

const SUMMARY = `${site.legalName} (${site.name}) is a real estate brokerage serving Hall County and northern Gwinnett County, Georgia, along I-985 and I-85. Phone ${site.phone}.`;
const SERVICE_AREA = `Service area: ${PLACE_LIST}.`;
const LISTINGS = `Listings come directly from Georgia MLS. The site has no ads.`;

/** Every page the files list, by section. */
function directory({ facets, sellers, demo }: Data): Section[] {
  const facetPages = (kind: "feature" | "school"): Page[] =>
    (facets ?? [])
      .filter(({ facet }) => facet.kind === kind)
      .map(({ facet }) => {
        const { name, description } = facetCopy(facet);
        return { path: facet.path, name, about: withoutCall(description) };
      });
  const sections: Section[] = [
    {
      heading: "Main pages",
      pages: [
        ...(demo
          ? []
          : [
              { path: "/homes", name: "Homes for sale", about: "Search every listing on a map." },
              { path: "/areas", name: "Area guides" },
              { path: "/agents", name: "Our agents" },
            ]),
        { path: "/about", name: `About ${site.name}` },
        { path: "/contact", name: "Contact" },
      ],
    },
    {
      heading: "Homes for sale by place",
      pages: demo
        ? []
        : corridorAreas.map(({ slug }) => ({
            path: hubLink(slug).href,
            name: hubLink(slug).label,
            about: withoutCall(hubCopy(slug).description),
          })),
    },
    { heading: "Homes for sale by feature", pages: facetPages("feature") },
    { heading: "Homes for sale by high school attendance zone", pages: facetPages("school") },
    {
      heading: "Selling a home",
      pages: [
        {
          path: "/sell",
          name: "Sell your home",
          about: "How we sell homes, and a free valuation.",
        },
        ...(sellers ?? [])
          .filter((s) => s.indexable)
          .map(({ slug }) => {
            const { h1, description } = sellCopy(slug);
            return { path: `/sell/${slug}`, name: h1, about: withoutCall(description) };
          }),
      ],
    },
    {
      heading: "Buyer guides",
      pages: [
        { path: "/guides", name: guidesIndex.h1, about: withoutCall(guidesIndex.description) },
        ...guides.map((g) => ({
          path: guideHref(g),
          name: g.h1,
          about: withoutCall(guideDescription(g)),
        })),
      ],
    },
  ];
  return sections.filter((s) => s.pages.length > 0);
}

const link = ({ path, name }: Page) => `[${name}](${absolute(path)})`;
const list = (items: readonly string[]) => items.map((item) => `- ${item}`).join("\n");
/** Paragraphs and lists, a blank line apart. */
const join = (blocks: readonly (string | false | null | undefined)[]) =>
  `${blocks.filter(Boolean).join("\n\n")}\n`;

export async function llmsTxt(): Promise<LlmsFile> {
  const data = await loadData();
  return {
    text: join([
      `# ${site.name}`,
      `> ${SUMMARY}`,
      `${SERVICE_AREA} ${LISTINGS}`,
      ...directory(data).flatMap(({ heading, pages }) => [
        `## ${heading}`,
        list(pages.map((p) => `${link(p)}${p.about ? `: ${p.about}` : ""}`)),
      ]),
      "## Optional",
      list([
        `[Full text](${absolute("/llms-full.txt")}): the answers and guide highlights in one file.`,
      ]),
    ]),
    complete: data.complete,
  };
}

/** The hub's answer with its live count, or what the page is about without one. */
function hubAnswer(slug: CorridorSlug, { sellers, updated }: Data): string {
  const copy = hubCopy(slug);
  const figures = sellers?.find((s) => s.slug === slug);
  return figures ? copy.answer(figures.count, updated) : copy.description;
}

export async function llmsFullTxt(): Promise<LlmsFile> {
  const data = await loadData();
  const { facets, sellers, updated, demo } = data;
  const selling = (sellers ?? []).filter((s) => s.indexable);
  const { steps, heading, end } = SELL_STEPS;
  return {
    text: join([
      `# ${site.name}`,
      `> ${SUMMARY}`,
      "## The firm",
      list([
        `Name: ${site.legalName}`,
        `Phone: ${site.phone}`,
        `Email: ${site.email}`,
        ...(site.hours ? [`Office hours: ${site.hours}`] : []),
        `Broker: ${site.broker.name}`,
        ...(site.brokerLicense
          ? [`Georgia Real Estate Commission firm license: ${site.brokerLicense}`]
          : []),
        `Website: ${INDEXNOW_ORIGIN}`,
      ]),
      `${site.name} helps people buy and sell homes, land, farms, lake and commercial property. ${LISTINGS}`,

      "## Service area",
      `Hall County and northern Gwinnett County along I-985 and I-85: ${PLACE_LIST}.`,
      ...(demo
        ? []
        : corridorAreas.flatMap(({ slug }) => [
            `### ${hubLink(slug).label}`,
            hubAnswer(slug, data),
            ...hubCopy(slug).notes.map((n) => n.text),
            absolute(hubLink(slug).href),
          ])),

      ...(facets?.length
        ? [
            "## Homes by feature and high school attendance zone",
            "Each page lists the active homes the Georgia MLS feed marks that way, with a live count.",
            SCHOOL_ZONE_NOTE.text,
          ]
        : []),

      "## Selling a home",
      `### ${heading}`,
      steps.map((s, i) => `${i + 1}. ${s.title} ${s.text}`).join("\n"),
      end,
      ...selling.flatMap((s) => {
        const copy = sellCopy(s.slug);
        return [`### ${copy.h1}`, copy.answer({ ...s, updated }), absolute(`/sell/${s.slug}`)];
      }),

      "## Buyer guides",
      ...guides.flatMap((g) => [
        `### ${g.h1}`,
        g.answer,
        g.intro,
        list(g.sections.map((s) => s.heading)),
        absolute(guideHref(g)),
      ]),

      "## All pages",
      ...directory(data).flatMap((s) => [
        `### ${s.heading}`,
        list(s.pages.map((p) => `${p.name}: ${absolute(p.path)}`)),
      ]),

      !demo && "## About the listing data",
      !demo && mlsDisclaimer(updated),
    ]),
    complete: data.complete,
  };
}
