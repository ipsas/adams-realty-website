/**
 * schema.org JSON-LD for the firm (RealEstateAgent) and its agents (Person); office hours are parsed from `site.hours`.
 * Pure: only facts from src/config/site.ts and the agents table, and the base
 * URL is passed in, so tests can cover every "settings lack X" case. Optional
 * properties are left out, never set to `undefined`.
 * The broker is the one employee, referenced by her agent page's Person @id; the other agents
 * link back via their own Person's worksFor. The homepage also emits a WebSite node whose publisher
 * is the firm's @id (`/#organization`).
 * Left out (no provided facts, or no data on every page): geo, sameAs, priceRange, ratings/reviews.
 */
import { telHref } from "@/components/content/contact";
import { type Area, areaHref } from "@/config/areas";
import { corridorAreas } from "@/config/corridor";
import { facetCopy } from "@/config/facet-copy";
import type { Facet } from "@/config/facets";
import { site } from "@/config/site";
import { formatStreet } from "@/lib/format";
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
  /** `slug` is the broker's agent page (/agents/<slug>). */
  broker: { name: string; slug: string };
  market: { stateName: string; counties: readonly string[] };
};

export type AgentProfile = {
  slug: string;
  name: string;
  title: string | null;
  phone: string | null;
  email: string;
  photoUrl: string | null;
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

export type AdministrativeArea = { "@type": "AdministrativeArea"; name: string };

export type City = { "@type": "City"; name: string };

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
  areaServed?: (AdministrativeArea | City)[];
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
      isPartOf: { "@id": string };
      breadcrumb: { "@id": string };
      mainEntity: {
        "@type": "ItemList";
        numberOfItems: number;
        itemListElement: ListItemRef[];
      };
    },
    { "@type": "BreadcrumbList"; "@id": string; itemListElement: BreadcrumbItem[] },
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
    { "@type": "BreadcrumbList"; "@id": string; itemListElement: BreadcrumbItem[] },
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

export type AreasCollectionJsonLd = {
  "@context": "https://schema.org";
  "@graph": [
    {
      "@type": "CollectionPage";
      "@id": string;
      url: string;
      name: string;
      isPartOf: { "@id": string };
      publisher: { "@id": string };
      breadcrumb: { "@id": string };
      mainEntity: {
        "@type": "ItemList";
        numberOfItems: number;
        itemListElement: ListItemLink[];
      };
    },
    { "@type": "BreadcrumbList"; "@id": string; itemListElement: BreadcrumbItem[] },
  ];
};

/** The /homes breadcrumb: the phrase its heading starts with (`listingNoun`). */
export const HOMES_PAGE_CRUMB = "Homes for sale";

/** The bare /homes page's heading (`searchHeading` with no filters), its CollectionPage name. */
export const HOMES_PAGE_HEADING = `${HOMES_PAGE_CRUMB} in ${site.coverage.name}`;

/** Structural subset of a listing card the /homes builder reads; `ListingCardData` satisfies it. */
export type HomesListItem = {
  slug: string;
  addressLine1: string;
  unitNumber: string | null;
  hideAddress: boolean;
};

/** The same two nodes as /areas, about /homes. */
export type HomesCollectionJsonLd = AreasCollectionJsonLd;

/** The same two nodes as /areas, about a facet page. */
export type FacetJsonLd = AreasCollectionJsonLd;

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

/** The county the corridor cities follow in the #organization node's areaServed. */
const CORRIDOR_COUNTY = "Hall";

/** Corridor cities listed in areaServed, in this order, right after Hall County. */
const CORRIDOR_CITIES = [
  "Gainesville",
  "Oakwood",
  "Flowery Branch",
  "Buford",
  "Dacula",
  "Braselton",
  "Sugar Hill",
  "Hoschton",
] as const;

/**
 * Hall County (when served), then the corridor cities: the places the site is indexed for
 * (src/config/corridor.ts), not every county the firm serves. The caller omits areaServed,
 * cities included, when there are no counties.
 */
function areaServed(market: FirmSettings["market"]): (AdministrativeArea | City)[] {
  const county = (name: string): AdministrativeArea => ({
    "@type": "AdministrativeArea",
    name: `${name} County, ${market.stateName}`,
  });
  const cities = CORRIDOR_CITIES.map((name): City => ({
    "@type": "City",
    name: `${name}, ${market.stateName}`,
  }));
  return [
    ...(market.counties.includes(CORRIDOR_COUNTY) ? [county(CORRIDOR_COUNTY)] : []),
    ...cities,
  ];
}

export function organizationId(baseUrl: string): string {
  return `${trimSlash(baseUrl)}/#organization`;
}

export function websiteId(baseUrl: string): string {
  return `${trimSlash(baseUrl)}/#website`;
}

export function agentId(baseUrl: string, slug: string): string {
  return `${trimSlash(baseUrl)}/agents/${slug}#person`;
}

/** The firm, by the area it serves: no postal address, which only the footer shows. */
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
    url: `${trimSlash(baseUrl)}/`,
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
    ...(market.counties.length > 0 ? { areaServed: areaServed(market) } : {}),
    employee: { "@id": agentId(baseUrl, settings.broker.slug) },
  };
}

export function agentJsonLd(
  agent: AgentProfile,
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): PersonJsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": agentId(baseUrl, agent.slug),
    name: agent.name,
    url: absolute(baseUrl, `/agents/${agent.slug}`),
    ...(agent.title ? { jobTitle: agent.title } : {}),
    ...(agent.phone ? { telephone: e164(agent.phone) } : {}),
    email: agent.email,
    ...(agent.photoUrl ? { image: absolute(baseUrl, agent.photoUrl) } : {}),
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
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: settings.name, item: base },
          { "@type": "ListItem", position: 2, name: AGENTS_PAGE_TITLE, item: url },
        ],
      },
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
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: settings.name, item: base },
          { "@type": "ListItem", position: 2, name: "Sell", item: url },
        ],
      },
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

/**
 * The /areas hub as a CollectionPage whose ItemList links each guide (in the order the page shows
 * them), plus its breadcrumbs. Only each guide's URL and name: no live counts, prices or dates.
 */
export function areasCollectionJsonLd(
  guides: readonly Pick<Area, "slug" | "name">[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): AreasCollectionJsonLd {
  const base = trimSlash(baseUrl);
  const url = `${base}/areas`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#webpage`,
        url,
        name: AREAS_PAGE_TITLE,
        isPartOf: { "@id": websiteId(baseUrl) },
        publisher: { "@id": organizationId(baseUrl) },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: guides.length,
          itemListElement: guides.map((g, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: absolute(baseUrl, areaHref(g)),
            name: g.name,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: settings.name, item: base },
          { "@type": "ListItem", position: 2, name: AREAS_PAGE_TITLE, item: url },
        ],
      },
    ],
  };
}

/**
 * The bare /homes page as a CollectionPage whose ItemList links each listing card (in the order the
 * page shows them), plus its breadcrumbs. Only each listing's URL and the street line its card
 * shows, so a withheld address stays withheld: no prices, statuses, dates or search totals.
 */
export function homesCollectionJsonLd(
  listings: readonly HomesListItem[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): HomesCollectionJsonLd {
  const base = trimSlash(baseUrl);
  const url = `${base}/homes`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#webpage`,
        url,
        name: HOMES_PAGE_HEADING,
        isPartOf: { "@id": websiteId(baseUrl) },
        publisher: { "@id": organizationId(baseUrl) },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: listingItemList(listings, baseUrl),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: settings.name, item: base },
          { "@type": "ListItem", position: 2, name: HOMES_PAGE_CRUMB, item: url },
        ],
      },
    ],
  };
}

/**
 * A facet page (src/config/facets.ts) as a CollectionPage whose ItemList links each listing
 * card, as /homes does, plus its breadcrumbs. Its name has no live count, like its title.
 */
export function facetJsonLd(
  facet: Facet,
  listings: readonly HomesListItem[],
  baseUrl: string,
  settings: Pick<FirmSettings, "name"> = site,
): FacetJsonLd {
  const base = trimSlash(baseUrl);
  const url = `${base}${facet.path}`;
  const { name, crumb } = facetCopy(facet);
  const guide =
    facet.kind === "feature" ? corridorAreas.find((a) => a.slug === facet.place) : undefined;
  const crumbs = [
    { name: settings.name, item: base },
    { name: AREAS_PAGE_TITLE, item: `${base}/areas` },
    ...(guide ? [{ name: guide.name, item: absolute(baseUrl, areaHref(guide)) }] : []),
    { name: crumb, item: url },
  ];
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
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: listingItemList(listings, baseUrl),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
      },
    ],
  };
}

/** The listing cards a page shows, in order: each one's URL and the street line on its card. */
function listingItemList(listings: readonly HomesListItem[], baseUrl: string) {
  return {
    "@type": "ItemList" as const,
    numberOfItems: listings.length,
    itemListElement: listings.map((l, i) => ({
      "@type": "ListItem" as const,
      position: i + 1,
      url: absolute(baseUrl, `/homes/${l.slug}`),
      name: formatStreet(l),
    })),
  };
}
