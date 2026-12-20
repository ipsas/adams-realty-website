import { type CorridorSlug, corridorAreas } from "@/config/corridor";
import { BRASELTON_NOTE, CALL, type FacetNote, LAKE_NOTE, opening } from "@/config/facet-copy";
import { site } from "@/config/site";
import { formatNumber } from "@/lib/format";
import type { PageLink } from "@/lib/facets/pages";

/**
 * The words on the nine corridor hubs (/areas/{place}), from the approved Step 8 copy. Titles
 * and descriptions never change with the feed; the H1 and the answer paragraph carry the live
 * count. Change Area.updated (src/config/areas.ts) with the wording: it dates the hubs in the
 * sitemap.
 */

export type HubCopy = {
  /** The whole <title>, ending "| Adams Realty". */
  title: string;
  description: string;
  h1: (count: number) => string;
  /** The opening paragraph. `updated` is the last feed refresh, left out when unknown. */
  answer: (count: number, updated: Date | null) => string;
  /** Separate blocks right below the answer. */
  notes: FacetNote[];
  /** Above the links to the place's feature and school pages. */
  featureIntro: string;
  schools: { heading: string; intro?: string };
  nearby: PageLink[];
  /** The place's seller page. */
  sell: PageLink;
  /** Hall County's own sections. */
  county?: { snapshot: string; cities: LinkSection; land: Omit<LinkSection, "links"> };
};

type LinkSection = { heading: string; intro: string; links: PageLink[] };

export const NEARBY_HEADING = "Nearby along I-985 and I-85";
export const NEARBY_INTRO = "Browse homes for sale in nearby places along I-985 and I-85.";

export type PlaceWords = {
  name: string;
  /** "Gainesville, GA", or "Lake Lanier". */
  full: string;
  /** "in Gainesville, GA", or "on Lake Lanier". */
  where: string;
};

export function placeWords(slug: CorridorSlug): PlaceWords {
  const { name } = corridorAreas.find((a) => a.slug === slug)!;
  const lake = slug === "lake-lanier";
  const full = lake ? name : `${name}, GA`;
  return { name, full, where: `${lake ? "on" : "in"} ${full}` };
}

/** The neighbors each hub and seller page links, in their approved order. */
export const NEARBY: Record<CorridorSlug, readonly CorridorSlug[]> = {
  gainesville: ["oakwood", "flowery-branch", "lake-lanier", "hall-county", "buford"],
  "flowery-branch": ["oakwood", "gainesville", "buford", "lake-lanier", "hall-county"],
  oakwood: ["gainesville", "flowery-branch", "hall-county", "lake-lanier"],
  buford: ["sugar-hill", "flowery-branch", "lake-lanier", "dacula", "braselton"],
  "sugar-hill": ["buford", "lake-lanier", "flowery-branch", "dacula"],
  braselton: ["dacula", "buford", "flowery-branch", "hall-county"],
  dacula: ["braselton", "buford", "sugar-hill"],
  "lake-lanier": ["gainesville", "flowery-branch", "buford", "sugar-hill", "hall-county"],
  "hall-county": ["gainesville", "flowery-branch", "oakwood", "lake-lanier", "buford", "braselton"],
};

/** A hub as a link: "Gainesville, GA homes for sale", "Lake Lanier homes for sale". */
export function hubLink(slug: CorridorSlug): PageLink {
  return { href: `/areas/${slug}`, label: `${placeWords(slug).full} homes for sale` };
}

/** What the hub's meta description says the place is. */
const ABOUT: Record<CorridorSlug, string> = {
  gainesville: "the Hall County seat on Lake Lanier",
  "flowery-branch": "a Hall County city on Lake Lanier and I-985",
  oakwood: "a Hall County city on I-985",
  buford: "a city in Gwinnett and Hall counties",
  "sugar-hill": "a city in northern Gwinnett County",
  braselton: "a town across four counties",
  dacula: "a city in eastern Gwinnett County",
  "lake-lanier": "listings the MLS marks on Lake Lanier",
  "hall-county": "homes, land and lake property",
};

function description(slug: CorridorSlug): string {
  const { full } = placeWords(slug);
  const lead = slug === "lake-lanier" ? `${full} homes for sale` : `Homes for sale in ${full}`;
  const end =
    slug === "hall-county"
      ? "with listings by city, acreage and school zone"
      : "with homes by feature and school zone";
  return `${lead}: ${ABOUT[slug]}, ${end}. ${CALL}`;
}

/** Places with few large lots, whose hubs say "lot size" instead of "acreage". */
const LOT_SIZE_PLACES: readonly CorridorSlug[] = ["oakwood", "sugar-hill"];

/** The rest of the answer paragraph, after the live count. */
function detail(slug: CorridorSlug, one: boolean): string {
  if (slug === "hall-county") {
    return one
      ? "You can also browse Hall County by city, by lot size or by high school attendance zone, or call the office to ask about homes coming to market."
      : "Browse by city, by lot size from 1 to 10+ acres, or by high school attendance zone, or call the office for help narrowing your search.";
  }
  const start = one ? "You can also browse by feature" : "Narrow the list by feature";
  const land = LOT_SIZE_PLACES.includes(slug) ? "lot size" : "acreage";
  const end =
    slug === "lake-lanier"
      ? "and check each listing for water frontage"
      : "or call the office for help with your search";
  return `${start}, such as primary on main, no HOA or ${land}, or by high school attendance zone, ${end}.`;
}

const HALL_COUNTY: HubCopy["county"] = {
  snapshot:
    "Market snapshot figures on this page cover active listings for sale now, such as the number of homes for sale, the median list price and the price range. They update from the Georgia MLS feed.",
  cities: {
    heading: "Hall County cities and towns",
    intro:
      "Hall County listings cover Gainesville, Flowery Branch, Oakwood and the Hall County parts of Lake Lanier, Buford and Braselton, plus unincorporated areas of the county. Choose a city to see its homes for sale.",
    links: NEARBY["hall-county"].map(hubLink),
  },
  land: {
    heading: "Hall County homes with land",
    intro:
      "If you want homes with land in Hall County, start with the lot size that fits your plans. Each page below lists active Hall County listings with at least that much land, based on the lot size in the Georgia MLS feed.",
  },
};

export function hubCopy(slug: CorridorSlug): HubCopy {
  const { name, full, where } = placeWords(slug);
  const hall = slug === "hall-county";
  // "Flowery Branch, GA Homes for Sale & Area Guide | Adams Realty" would run past 60 characters.
  const guide = slug === "flowery-branch" ? "Guide" : "Area Guide";
  return {
    title: `${full} Homes for Sale & ${guide} | ${site.name}`,
    description: description(slug),
    h1: (count) => `${formatNumber(count)} ${count === 1 ? "Home" : "Homes"} for Sale ${where}`,
    answer: (count, updated) => `${opening(count, where, updated)} ${detail(slug, count === 1)}`,
    notes: [
      ...(slug === "lake-lanier" ? [LAKE_NOTE] : []),
      ...(slug === "braselton" ? [BRASELTON_NOTE] : []),
    ],
    featureIntro: `Looking for something specific? These pages list ${name} homes by feature or by high school attendance zone.`,
    schools: hall
      ? {
          heading: `${name} homes by high school attendance zone`,
          intro:
            "These pages list active homes in Hall County by the high school attendance zone recorded on each Georgia MLS listing. Each link shows homes listed in that school's attendance zone.",
        }
      : { heading: `${name} homes by high school` },
    nearby: NEARBY[slug].map(hubLink),
    sell: {
      href: `/sell/${slug}`,
      label: slug === "lake-lanier" ? `Selling a ${name} home` : `Selling a home in ${name}`,
    },
    ...(hall ? { county: HALL_COUNTY } : {}),
  };
}
