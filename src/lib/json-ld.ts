/**
 * schema.org JSON-LD for the firm (RealEstateAgent), its agents (Person) and the site's pages.
 * Pure: only facts from src/config/site.ts and the agents table, and the base
 * URL is passed in, so tests can cover every "settings lack X" case. Optional
 * properties are left out, never set to `undefined`.
 *
 * The root layout emits the one full firm node (`/#real-estate-agent`) on every page with the
 * site header. Other nodes point at its @id (`firmRef` repeats its name and phone, where the
 * phone belongs beside the page), so nothing else may describe the firm differently. The broker
 * is the one employee, referenced by the broker's agent page's Person @id; agents link back via
 * their own Person's worksFor.
 * Left out: the postal address (only the footer shows it), and geo, sameAs, priceRange and
 * ratings/reviews (no provided facts: `site.social` holds no real profile yet). No node names
 * Royston or Franklin County.
 */
import { telHref } from "@/components/content/contact";
import { type Area, areaHref } from "@/config/areas";
import { corridorAreas } from "@/config/corridor";
import { facetCopy } from "@/config/facet-copy";
import type { Facet } from "@/config/facets";
import { type Guide, GUIDES_UPDATED } from "@/config/guides";
import { type SellCopy, SELL_STEPS } from "@/config/sell-copy";
import { site } from "@/config/site";
import { formatStreet } from "@/lib/format";
import { guideDescription, guideHref, guideQuestions } from "@/lib/guides/resolve";
import { OG_DEFAULT_IMAGE } from "@/lib/og";

export type OpeningHours = { dayOfWeek: readonly string[]; opens: string; closes: string };

/** Structural subset of `site` the firm builder reads; `site` satisfies it. */
export type FirmSettings = {
  name: string;
  legalName: string;
  phone: string;
  email: string;
  hours: string | null;
  brokerLicense: string | null;
  /** `slug` is the broker's agent page (/agents/<slug>); `cell` is only ever an attribution line. */
  broker: { name: string; slug: string; cell?: string | null };
  market: { stateName: string };
};

export type AgentProfile = {
  slug: string;
  name: string;
  title: string | null;
  phone: string | null;
  email: string;
  photoUrl: string | null;
  /** The agent's own license number, which their page shows whenever it is set. */
  licenseNumber?: string | null;
};

export type PostalAddress = {
  "@type": "PostalAddress";
  streetAddress?: string;
  addressLocality: string;
  addressRegion: string;
  postalCode?: string;
  addressCountry: "US";
};

export type OpeningHoursSpecification = {
  "@type": "OpeningHoursSpecification";
  dayOfWeek: readonly string[];
  opens: string;
  closes: string;
};

export type PropertyValue = { "@type": "PropertyValue"; propertyID: string; value: string };

export type State = { "@type": "State"; name: string };

export type ServedArea = {
  "@type": "City" | "AdministrativeArea";
  name: string;
  containedInPlace: State;
};

/** The firm as other nodes name it: the sitewide node's @id with its name and phone. */
export type FirmRef = {
  "@type": "RealEstateAgent";
  "@id": string;
  name: string;
  telephone: string;
};

export type RealEstateAgentJsonLd = {
  "@context": "https://schema.org";
  "@type": "RealEstateAgent";
  "@id": string;
  name: string;
  alternateName: readonly string[];
  legalName: string;
  url: string;
  logo: string;
  image: string;
  telephone: string;
  email: string;
  openingHoursSpecification?: OpeningHoursSpecification[];
  identifier?: PropertyValue;
  areaServed: ServedArea[];
  employee: { "@id": string };
};

export type PersonJsonLd = {
  "@context": "https://schema.org";
  "@type": "Person";
  "@id": string;
  name: string;
  url: string;
  jobTitle?: string;
  telephone?: string;
  email: string;
  image?: string;
  hasCredential?: {
    "@type": "EducationalOccupationalCredential";
    credentialCategory: "license";
    identifier: string;
  };
  worksFor: { "@type": "RealEstateAgent"; "@id": string; name: string };
};

export type WebSiteJsonLd = {
  "@context": "https://schema.org";
  "@type": "WebSite";
  "@id": string;
  name: string;
  alternateName: readonly string[];
  url: string;
  publisher: { "@id": string };
};

/** The /agents page title, shared by its metadata and its CollectionPage name. */
export const AGENTS_PAGE_TITLE = "Our agents";

export type ListItemRef = { "@type": "ListItem"; position: number; item: { "@id": string } };

export type BreadcrumbItem = { "@type": "ListItem"; position: number; name: string; item: string };

export type BreadcrumbList = {
  "@type": "BreadcrumbList";
  "@id": string;
  itemListElement: BreadcrumbItem[];
};

export type AgentsCollectionJsonLd = {
  "@context": "https://schema.org";
  "@graph": [
    {
      "@type": "CollectionPage";
      "@id": string;
      url: string;
      name: string;
      about: { "@id": string };
      publisher: { "@id": string };
      provider: FirmRef;
      isPartOf: { "@id": string };
      breadcrumb: { "@id": string };
      mainEntity: {
        "@type": "ItemList";
        numberOfItems: number;
        itemListElement: ListItemRef[];
      };
    },
    BreadcrumbList,
  ];
};

/** The settings the /sell page and its JSON-LD read; `site` satisfies it. */
export type SellPageSettings = Pick<FirmSettings, "name"> & {
  market: { focus: { city: string; lake: string } };
};

/** The /sell page title, shared by its metadata and its WebPage name. */
export function sellPageTitle(settings: SellPageSettings = site): string {
  return `Sell your home near ${settings.market.focus.city}`;
}

export type SellPageJsonLd = {
  "@context": "https://schema.org";
  "@graph": [
    {
      "@type": "WebPage";
      "@id": string;
      url: string;
      name: string;
      isPartOf: { "@id": string };
      about: { "@id": string };
      breadcrumb: { "@id": string };
    },
    BreadcrumbList,
    {
      "@type": "Service";
      "@id": string;
      name: string;
      serviceType: string;
      description: string;
      provider: { "@id": string };
      offers: { "@type": "Offer"; name: string; price: string; priceCurrency: string };
    },
  ];
};

/** The /areas hub title, shared by its metadata, its CollectionPage name and its breadcrumb. */
export const AREAS_PAGE_TITLE = "Area guides";

export type ListItemLink = { "@type": "ListItem"; position: number; url: string; name: string };

/** A collection page's graph: the page, listing its items in the order it shows them, and its breadcrumbs. */
export type CollectionJsonLd<Item = ListItemLink> = {
  "@context": "https://schema.org";
  "@graph": [
    {
      "@type": "CollectionPage";
      "@id": string;
      url: string;
      name: string;
      isPartOf: { "@id": string };
      publisher: { "@id": string };
      provider: FirmRef;
      breadcrumb: { "@id": string };
      mainEntity: { "@type": "ItemList"; numberOfItems: number; itemListElement: Item[] };
    },
    BreadcrumbList,
  ];
};

/** The /homes breadcrumb: the phrase its heading starts with (`listingNoun`). */
export const HOMES_PAGE_CRUMB = "Homes for sale";

/** The bare /homes page's heading (`searchHeading` with no filters), its CollectionPage name. */
export const HOMES_PAGE_HEADING = `${HOMES_PAGE_CRUMB} in ${site.coverage.name}`;

/** A page of the site: its path and its name. */
export type PageRef = { path: string; name: string };

/** Structural subset of a listing card the facet builder reads; `ListingCardData` satisfies it. */
export type ListedHome = {
  slug: string;
  addressLine1: string;
  unitNumber: string | null;
  hideAddress: boolean;
  listPrice: number;
};

/** A listing card: its link and street line, and the listing at the card's price. */
export type ListedHomeItem = ListItemLink & {
  item: {
    "@type": "RealEstateListing";
    /** The listing page's own RealEstateListing node. */
    "@id": string;
    url: string;
    name: string;
    offers: { "@type": "Offer"; price: number; priceCurrency: "USD" };
  };
};

/** JSON for a `<script type="application/ld+json">`; escaping "<" keeps any text from closing the tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function trimSlash(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

/** Absolute URL for a site path; already-absolute URLs are kept as they are. */
function absolute(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${trimSlash(baseUrl)}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** "(706) 246-0053" → "+17062460053". */
function e164(phone: string): string {
  return telHref(phone).replace(/^tel:/, "");
}

/** "(706) 246-0053" → "+1-706-246-0053"; anything but a +1 ten-digit number keeps its E.164 form. */
function intlDashed(phone: string): string {
  const intl = e164(phone);
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(intl);
  return m ? `+1-${m[1]}-${m[2]}-${m[3]}` : intl;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
const HOURS_RE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[–-](Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.m\.[–-](\d{1,2})(?::(\d{2}))?\s*([ap])\.m\.$/;

/** "9", undefined, "a" → "09:00"; null for an hour outside 1–12 or minutes outside 00–59. */
function toTime(h: string, mm: string | undefined, ap: string): string | null {
  const hour = Number(h);
  const minutes = mm === undefined ? 0 : Number(mm);
  if (hour < 1 || hour > 12 || minutes > 59) return null;
  const h24 = (hour % 12) + (ap === "p" ? 12 : 0);
  return `${String(h24).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * `site.hours` ("Mon–Fri, 9 a.m.–5 p.m.") → { dayOfWeek: Monday…Friday, opens "09:00", closes "17:00" }.
 * Strict: null, any other wording, a range that wraps the week, or a close time not after the open
 * time returns null, and the caller omits openingHoursSpecification rather than guess.
 */
export function parseOfficeHours(hours: string | null): OpeningHours | null {
  const m = hours ? HOURS_RE.exec(hours) : null;
  if (!m) return null;
  const from = DAYS.indexOf(m[1] as (typeof DAYS)[number]);
  const to = DAYS.indexOf(m[2] as (typeof DAYS)[number]);
  if (to < from) return null;
  const opens = toTime(m[3], m[4], m[5]);
  const closes = toTime(m[6], m[7], m[8]);
  if (!opens || !closes || closes <= opens) return null;
  return { dayOfWeek: DAY_NAMES.slice(from, to + 1), opens, closes };
}

/**
 * The places the site is indexed for (src/config/corridor.ts), not every county the firm
 * serves: the eight towns and lake, then Hall County.
 */
function areaServed({ stateName }: FirmSettings["market"]): ServedArea[] {
  const containedInPlace: State = { "@type": "State", name: stateName };
  return [false, true].flatMap((county) =>
    corridorAreas
      .filter((a) => !!a.wholeCounty === county)
      .map((a) => ({
        "@type": county ? ("AdministrativeArea" as const) : ("City" as const),
        name: a.name,
        containedInPlace,
      })),
  );
}

export function organizationId(baseUrl: string): string {
  return `${trimSlash(baseUrl)}/#real-estate-agent`;
}

export function websiteId(baseUrl: string): string {
  return `${trimSlash(baseUrl)}/#website`;
}

export function agentId(baseUrl: string, slug: string): string {
  return `${trimSlash(baseUrl)}/agents/${slug}#person`;
}

/** The firm as the provider of a page: the sitewide node's @id, name and phone. */
export function firmRef(
  baseUrl: string,
  settings: Pick<FirmSettings, "name" | "phone"> = site,
): FirmRef {
  return {
    "@type": "RealEstateAgent",
    "@id": organizationId(baseUrl),
    name: settings.name,
    telephone: intlDashed(settings.phone),
  };
}

/** A page's BreadcrumbList node; its last crumb is the page itself. */
function breadcrumbList(baseUrl: string, crumbs: readonly PageRef[]): BreadcrumbList {
  const items = crumbs.map((c, i): BreadcrumbItem => ({
    "@type": "ListItem",
    position: i + 1,
    name: c.name,
    item: c.path === "/" ? trimSlash(baseUrl) : absolute(baseUrl, c.path),
  }));
  return {
    "@type": "BreadcrumbList",
    "@id": `${items[items.length - 1].item}#breadcrumb`,
    itemListElement: items,
  };
}

/**
 * Breadcrumbs for a page with no graph of its own (About, Contact, the policies, an agent):
 * the home page, then `crumbs`, the last of them the page itself.
 */
export function breadcrumbJsonLd(
  crumbs: readonly PageRef[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): { "@context": "https://schema.org" } & BreadcrumbList {
  return {
    "@context": "https://schema.org",
    ...breadcrumbList(baseUrl, [{ name: settings.name, path: "/" }, ...crumbs]),
  };
}

/** The firm, by the area it serves: the one full node, the same on every page. */
export function organizationJsonLd(
  baseUrl: string,
  settings: FirmSettings = site,
): RealEstateAgentJsonLd {
  const { hours, brokerLicense, market } = settings;
  const opening = parseOfficeHours(hours);
  return {
    "@context": "https://schema.org",
    "@type": "RealEstateAgent",
    "@id": organizationId(baseUrl),
    name: settings.name,
    alternateName: [settings.legalName],
    legalName: settings.legalName,
    url: trimSlash(baseUrl),
    // src/app/icon.svg, served at /icon.svg.
    logo: absolute(baseUrl, "/icon.svg"),
    image: absolute(baseUrl, OG_DEFAULT_IMAGE.url),
    telephone: intlDashed(settings.phone),
    email: settings.email,
    ...(opening
      ? {
          openingHoursSpecification: [
            {
              "@type": "OpeningHoursSpecification" as const,
              dayOfWeek: opening.dayOfWeek,
              opens: opening.opens,
              closes: opening.closes,
            },
          ],
        }
      : {}),
    ...(brokerLicense
      ? {
          identifier: {
            "@type": "PropertyValue" as const,
            propertyID: "Georgia Real Estate Commission firm license",
            value: brokerLicense,
          },
        }
      : {}),
    areaServed: areaServed(market),
    employee: { "@id": agentId(baseUrl, settings.broker.slug) },
  };
}

/**
 * The number a Person node gives. The broker's cell is only ever an attribution line, never a
 * contact point in the schema, so the broker's Person (the broker's page, or any profile that
 * carries the broker's cell) gives the office line, as the firm node does. Other agents keep
 * their own number, and one with none gives none.
 */
function personTelephone(
  agent: Pick<AgentProfile, "slug" | "phone">,
  settings: Pick<FirmSettings, "phone" | "broker">,
): string | null {
  const { broker } = settings;
  const brokerCell =
    !!agent.phone && !!broker.cell && telHref(agent.phone) === telHref(broker.cell);
  return agent.slug === broker.slug || brokerCell ? settings.phone : agent.phone;
}

export function agentJsonLd(
  agent: AgentProfile,
  baseUrl: string,
  settings: Pick<FirmSettings, "name" | "phone" | "broker"> = site,
): PersonJsonLd {
  const telephone = personTelephone(agent, settings);
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": agentId(baseUrl, agent.slug),
    name: agent.name,
    url: absolute(baseUrl, `/agents/${agent.slug}`),
    ...(agent.title ? { jobTitle: agent.title } : {}),
    ...(telephone ? { telephone: intlDashed(telephone) } : {}),
    email: agent.email,
    ...(agent.photoUrl ? { image: absolute(baseUrl, agent.photoUrl) } : {}),
    ...(agent.licenseNumber
      ? {
          hasCredential: {
            "@type": "EducationalOccupationalCredential" as const,
            credentialCategory: "license" as const,
            identifier: agent.licenseNumber,
          },
        }
      : {}),
    worksFor: { "@type": "RealEstateAgent", "@id": organizationId(baseUrl), name: settings.name },
  };
}

export function websiteJsonLd(
  baseUrl: string,
  settings: Pick<FirmSettings, "name" | "legalName"> = site,
): WebSiteJsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": websiteId(baseUrl),
    name: settings.name,
    alternateName: [settings.legalName],
    url: `${trimSlash(baseUrl)}/`,
    publisher: { "@id": organizationId(baseUrl) },
  };
}

/**
 * The /agents index as a CollectionPage whose ItemList references each agent's Person @id (in
 * display order), plus its breadcrumbs. The Person and firm nodes live on their own pages; this
 * graph only points at their @ids.
 */
export function agentsCollectionJsonLd(
  agents: readonly { slug: string }[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): AgentsCollectionJsonLd {
  const base = trimSlash(baseUrl);
  const url = `${base}/agents`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#webpage`,
        url,
        name: AGENTS_PAGE_TITLE,
        about: { "@id": organizationId(baseUrl) },
        publisher: { "@id": organizationId(baseUrl) },
        provider: firmRef(baseUrl),
        isPartOf: { "@id": websiteId(baseUrl) },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: agents.length,
          itemListElement: agents.map((a, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: { "@id": agentId(baseUrl, a.slug) },
          })),
        },
      },
      breadcrumbList(baseUrl, [
        { name: settings.name, path: "/" },
        { name: AGENTS_PAGE_TITLE, path: "/agents" },
      ]),
    ],
  };
}

/**
 * /sell as a WebPage about the firm, its breadcrumbs, and the firm's selling Service with its
 * free valuation Offer. The description is the hero paragraph's text; only facts the page shows
 * (no area served, hours, sameAs or ratings).
 */
export function sellPageJsonLd(baseUrl: string, settings: SellPageSettings = site): SellPageJsonLd {
  const base = trimSlash(baseUrl);
  const url = `${base}/sell`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: sellPageTitle(settings),
        isPartOf: { "@id": websiteId(baseUrl) },
        about: { "@id": organizationId(baseUrl) },
        breadcrumb: { "@id": `${url}#breadcrumb` },
      },
      breadcrumbList(baseUrl, [
        { name: settings.name, path: "/" },
        { name: "Sell", path: "/sell" },
      ]),
      {
        "@type": "Service",
        "@id": `${url}#service`,
        name: "Sell with Adams",
        serviceType: "Real estate listing and selling",
        description: `Houses in town, homes on ${settings.market.focus.lake}, acreage, farms and commercial property — with one local point of contact from list to close. Start with a free, no-obligation valuation.`,
        provider: { "@id": organizationId(baseUrl) },
        offers: {
          "@type": "Offer",
          name: "Free, no-obligation valuation",
          price: "0",
          priceCurrency: "USD",
        },
      },
    ],
  };
}

/** A seller page's breadcrumbs, as it shows them. */
export function sellPlaceCrumbs(path: string, copy: Pick<SellCopy, "crumb">): PageRef[] {
  return [
    { name: "Home", path: "/" },
    { name: "Sell", path: "/sell" },
    { name: copy.crumb, path },
  ];
}

/**
 * A seller page (/sell/{place}) as a WebPage about the firm, its breadcrumbs, and the firm's
 * comparative market analysis as a free Service: words the page shows, with no live figure.
 */
export function sellPlaceJsonLd(path: string, copy: SellCopy, baseUrl: string) {
  const url = absolute(baseUrl, path);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: copy.h1,
        isPartOf: { "@id": websiteId(baseUrl) },
        about: { "@id": organizationId(baseUrl) },
        provider: firmRef(baseUrl),
        breadcrumb: { "@id": `${url}#breadcrumb` },
      },
      breadcrumbList(baseUrl, sellPlaceCrumbs(path, copy)),
      {
        "@type": "Service",
        "@id": `${url}#service`,
        name: "Comparative market analysis",
        serviceType: "Comparative market analysis",
        description: SELL_STEPS.steps[0].text,
        provider: { "@id": organizationId(baseUrl) },
        offers: {
          "@type": "Offer",
          name: "Free comparative market analysis",
          price: "0",
          priceCurrency: "USD",
        },
      },
    ],
  };
}

/** The breadcrumbs /guides shows. */
export const GUIDES_INDEX_CRUMBS: readonly PageRef[] = [
  { name: "Home", path: "/" },
  { name: "Guides", path: "/guides" },
];

/** A buyer guide's breadcrumbs, as it shows them. */
export function buyerGuideCrumbs(guide: Pick<Guide, "slug" | "crumb">): PageRef[] {
  return [...GUIDES_INDEX_CRUMBS, { name: guide.crumb, path: guideHref(guide) }];
}

/** /guides as a CollectionPage whose ItemList links each guide in the order shown. */
export function guidesCollectionJsonLd(
  name: string,
  guides: readonly Pick<Guide, "slug" | "h1">[],
  baseUrl: string,
): CollectionJsonLd {
  return collectionJsonLd(
    name,
    GUIDES_INDEX_CRUMBS,
    guides.map((g, i) => listItem({ path: guideHref(g), name: g.h1 }, i, baseUrl)),
    baseUrl,
  );
}

/**
 * A buyer guide (/guides/{slug}) as an Article by the firm, its breadcrumbs, and its questions
 * as a FAQPage. Pass the guide the page renders (`getGuide`): the questions and answers are
 * read from the same sections, so they are word for word the visible ones.
 */
export function guideJsonLd(guide: Guide, baseUrl: string) {
  const url = absolute(baseUrl, guideHref(guide));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#article`,
        url,
        mainEntityOfPage: url,
        headline: guide.h1,
        description: guideDescription(guide),
        dateModified: GUIDES_UPDATED,
        inLanguage: "en-US",
        author: firmRef(baseUrl),
        publisher: { "@id": organizationId(baseUrl) },
        isPartOf: { "@id": websiteId(baseUrl) },
      },
      breadcrumbList(baseUrl, buyerGuideCrumbs(guide)),
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        url,
        mainEntity: guideQuestions(guide).map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
    ],
  };
}

/** A collection page's graph; the last of `crumbs` is the page itself. */
function collectionJsonLd<Item>(
  name: string,
  crumbs: readonly PageRef[],
  items: Item[],
  baseUrl: string,
): CollectionJsonLd<Item> {
  const url = absolute(baseUrl, crumbs[crumbs.length - 1].path);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#webpage`,
        url,
        name,
        isPartOf: { "@id": websiteId(baseUrl) },
        publisher: { "@id": organizationId(baseUrl) },
        provider: firmRef(baseUrl),
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: { "@type": "ItemList", numberOfItems: items.length, itemListElement: items },
      },
      breadcrumbList(baseUrl, crumbs),
    ],
  };
}

function listItem(page: PageRef, index: number, baseUrl: string): ListItemLink {
  return {
    "@type": "ListItem",
    position: index + 1,
    url: absolute(baseUrl, page.path),
    name: page.name,
  };
}

/**
 * The /areas hub as a CollectionPage whose ItemList links each guide (in the order the page shows
 * them), plus its breadcrumbs. Only each guide's URL and name: no live counts, prices or dates.
 */
export function areasCollectionJsonLd(
  guides: readonly Pick<Area, "slug" | "name">[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): CollectionJsonLd {
  return collectionJsonLd(
    AREAS_PAGE_TITLE,
    [
      { name: settings.name, path: "/" },
      { name: AREAS_PAGE_TITLE, path: "/areas" },
    ],
    guides.map((g, i) => listItem({ path: areaHref(g), name: g.name }, i, baseUrl)),
    baseUrl,
  );
}

/**
 * The bare /homes page as a CollectionPage whose ItemList links the site's landing pages (the
 * corridor guides and their facet pages: `getLandingPages`), plus its breadcrumbs. Never the
 * listings it shows: they're statewide and change by the hour, and each has its own page's schema.
 */
export function homesCollectionJsonLd(
  pages: readonly PageRef[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): CollectionJsonLd {
  return collectionJsonLd(
    HOMES_PAGE_HEADING,
    [
      { name: settings.name, path: "/" },
      { name: HOMES_PAGE_CRUMB, path: "/homes" },
    ],
    pages.map((p, i) => listItem(p, i, baseUrl)),
    baseUrl,
  );
}

/** A guide's breadcrumb, as `AreaBreadcrumb` shows it. */
function guideCrumbs(area: Pick<Area, "slug" | "name">): PageRef[] {
  return [
    { name: AREAS_PAGE_TITLE, path: "/areas" },
    { name: area.name, path: areaHref(area) },
  ];
}

/**
 * A facet page (src/config/facets.ts) as a CollectionPage whose ItemList is its listing cards
 * exactly: the same homes in the same order, each with its link, street line (so a withheld
 * address stays withheld) and price. Its breadcrumbs are the visible ones, and its name has no
 * live count, like its title.
 */
export function facetJsonLd(
  facet: Facet,
  homes: readonly ListedHome[],
  baseUrl: string,
): CollectionJsonLd<ListedHomeItem> {
  const { name, crumb } = facetCopy(facet);
  const guide =
    facet.kind === "feature" ? corridorAreas.find((a) => a.slug === facet.place) : undefined;
  return collectionJsonLd(
    name,
    [
      ...(guide ? guideCrumbs(guide) : [{ name: AREAS_PAGE_TITLE, path: "/areas" }]),
      { name: crumb, path: facet.path },
    ],
    homes.map((h, i): ListedHomeItem => {
      const link = listItem({ path: `/homes/${h.slug}`, name: formatStreet(h) }, i, baseUrl);
      return {
        ...link,
        item: {
          "@type": "RealEstateListing",
          "@id": `${link.url}#listing`,
          url: link.url,
          name: link.name,
          offers: { "@type": "Offer", price: h.listPrice, priceCurrency: "USD" },
        },
      };
    }),
    baseUrl,
  );
}

/**
 * A guide page as a Place (with its map center, address and county) plus its visible
 * breadcrumbs. A county guide is an AdministrativeArea in the state, with no town of its own.
 */
export function areaJsonLd(
  area: Area,
  baseUrl: string,
  market: { state: string; stateName: string } = site.market,
) {
  const url = absolute(baseUrl, areaHref(area));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": area.wholeCounty ? "AdministrativeArea" : "Place",
        "@id": `${url}#place`,
        name: area.name,
        description: area.description,
        url,
        geo: {
          "@type": "GeoCoordinates",
          latitude: area.center.lat,
          longitude: area.center.lng,
        },
        address: {
          "@type": "PostalAddress",
          ...(area.wholeCounty ? {} : { addressLocality: area.city }),
          addressRegion: market.state,
          addressCountry: "US",
        },
        containedInPlace: area.wholeCounty
          ? { "@type": "State", name: market.stateName }
          : area.counties.map((c) => ({
              "@type": "AdministrativeArea",
              name: `${c} County, ${market.stateName}`,
            })),
      },
      breadcrumbList(baseUrl, guideCrumbs(area)),
    ],
  };
}
