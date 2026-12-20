import { corridorAreas } from "@/config/corridor";
import type { Facet, FeatureFacet, FeatureSlug, SchoolFacet } from "@/config/facets";
import { site } from "@/config/site";
import { formatDate, formatNumber } from "@/lib/format";

/**
 * The words on the facet pages (src/config/facets.ts), from the approved Step 4 copy.
 * Titles and descriptions never change with the feed; the H1 and the answer paragraph carry
 * the live count. Change COPY_UPDATED with the wording: it dates the pages in the sitemaps.
 */

/** When this wording last changed (YYYY-MM-DD). */
export const COPY_UPDATED = "2026-12-19";

export type FacetNote = { id: "hoa" | "lake" | "braselton" | "school-zone"; text: string };

export type FacetCopy = {
  /** The whole <title>, ending "| Adams Realty". */
  title: string;
  /** The title without the site name: the page's name in its JSON-LD. */
  name: string;
  /** The meta description. */
  description: string;
  h1: (count: number) => string;
  /** The opening paragraph. `updated` is the last feed refresh, left out when unknown. */
  answer: (count: number, updated: Date | null) => string;
  /** Separate blocks right below the answer. */
  notes: FacetNote[];
  /** The block below the listing cards. */
  about: { heading: string; body: string };
  /** The page as a link from other pages. */
  label: string;
  /** The page as its own breadcrumb, short enough for a phone. */
  crumb: string;
};

/** How every meta description ends. */
export const CALL = `Call ${site.name} ${site.phone}.`;

/** The opening sentence: the firm, the live count, the refresh date and the phone number. */
export function opening(count: number, homes: string, updated: Date | null): string {
  const one = count === 1;
  return [
    `${site.name} shows ${formatNumber(count)} active ${one ? "home" : "homes"} for sale ${homes}`,
    ...(updated ? [`updated ${formatDate(updated)}`] : []),
    `and you can call ${site.phone} to ask about ${one ? "it" : "any of them"}.`,
  ].join(", ");
}

type Words = {
  /** Between the count and "for Sale" in the H1: "No HOA Homes". */
  heading: (homes: "Home" | "Homes") => string;
  title: (where: string) => string;
  /** After "active homes for sale" in the answer: "in Buford, GA listed as having no HOA". */
  homes: (where: string, lake: boolean) => string;
  /** Between that and the call to action in the description. */
  descriptionEnd?: string;
  /** The rest of the answer paragraph. */
  detail: (one: boolean) => string;
  about: FacetCopy["about"];
  label: string;
};

function acreage(min: "1" | "5" | "10", about: string): Words {
  const acres = `${min} ${min === "1" ? "acre" : "acres"}`;
  return {
    heading: (homes) => `${min}+ Acre ${homes}`,
    title: (where) => `${min}+ Acre Homes for Sale ${where}`,
    // "on Lake Lanier on 1 acre" would read twice.
    homes: (where, lake) => `${where} ${lake ? "with" : "on"} ${acres} or more`,
    detail: (one) =>
      one
        ? `If you want a home with land, this listing shows a lot of at least ${acres}, based on the lot size in the Georgia MLS feed.`
        : `If you want homes with land, every listing below shows a lot of at least ${acres}, based on the lot size in the Georgia MLS feed.`,
    about: { heading: `About homes on ${acres} or more`, body: about },
    label: `Homes on ${min}+ ${min === "1" ? "acre" : "acres"}`,
  };
}

const LOT_SIZE_SOURCE =
  "Lot size comes from the Georgia MLS feed, and listings with no lot size recorded are left out.";

const FEATURES: Record<FeatureSlug, Words> = {
  "primary-on-main": {
    heading: (homes) => `Primary on Main ${homes}`,
    title: (where) => `Primary on Main Homes ${where}`,
    homes: (where) => `${where} with the primary bedroom on the main level`,
    descriptionEnd: ", often called master on main",
    detail: (one) =>
      `${one ? "The home below is" : "Every home below is"} marked by the Georgia MLS feed as having the primary bedroom on the main level, often called "master on main."`,
    about: {
      heading: "About primary on main homes",
      body: `These are homes where the primary bedroom is on the main level. Listings and buyers use several names for the same layout: "master on main," "primary bedroom on main," or "main-level primary suite." A listing is included here only when the Georgia MLS feed marks it that way. If a listing you like is not marked, call ${site.name} at ${site.phone} and we can check the layout with you.`,
    },
    label: "Primary on main homes",
  },
  "no-hoa": {
    heading: (homes) => `No HOA ${homes}`,
    title: (where) => `No HOA Homes for Sale ${where}`,
    homes: (where) => `${where} listed as having no HOA`,
    detail: (one) =>
      `${one ? "This home is" : "Every home below is"} listed as having no HOA, sometimes called HOA-free. Listings with no HOA information are left out, so confirm HOA status before you buy.`,
    about: {
      heading: "About homes listed as having no HOA",
      body: `Homes with no homeowners association are often described as "HOA-free," "no HOA," or "without an HOA." This page shows only homes listed as having no HOA in Georgia MLS. A listing with no HOA answer recorded is treated as unknown and is not shown here, so a home that is not on this page is not necessarily in an HOA.`,
    },
    label: "No HOA homes",
  },
  "1-acre-plus": acreage(
    "1",
    `Buyers looking for homes with land often search by lot size. This page shows homes on 1 acre or more, which includes every home on the 5+ acre and 10+ acre pages for the same area. ${LOT_SIZE_SOURCE}`,
  ),
  "5-acres-plus": acreage(
    "5",
    `If you want more land, these are homes with land of 5 acres or more, sometimes called acreage homes or small farms. ${LOT_SIZE_SOURCE}`,
  ),
  "10-acres-plus": acreage(
    "10",
    `These are homes with land of 10 acres or more, sometimes called acreage homes, larger tracts, or farms. ${LOT_SIZE_SOURCE}`,
  ),
};

export const HOA_NOTE: FacetNote = {
  id: "hoa",
  text: `HOA information comes from the listing as entered in Georgia MLS. This page shows only homes listed as having no HOA. Listings where the HOA field is blank or not listed are treated as unknown and are left out, so a home missing from this page is not necessarily in an HOA. HOA status, rules and fees can change. Please confirm HOA status and any fees for a specific home with ${site.name} or the listing firm before you make an offer.`,
};

export const LAKE_NOTE: FacetNote = {
  id: "lake",
  text: "This Lake Lanier list is built from listings the MLS marks on Lake Lanier, using the lake field and lake-named neighborhoods, across Hall, Forsyth, Dawson, Gwinnett and Lumpkin counties. It is not limited to waterfront homes, so check each listing's details for water frontage or dock information.",
};

export const BRASELTON_NOTE: FacetNote = {
  id: "braselton",
  text: "Braselton listings here include homes the MLS places in Braselton or Hoschton.",
};

export const SCHOOL_ZONE_NOTE: FacetNote = {
  id: "school-zone",
  text: "School attendance zones come from the high school field on each Georgia MLS listing. That field can be incomplete, and zones can change. Before you buy, please verify the assigned schools for any home directly with the school district.",
};

function featureCopy(facet: FeatureFacet): FacetCopy {
  const words = FEATURES[facet.feature];
  const place = corridorAreas.find((a) => a.slug === facet.place)!.name;
  const lake = facet.place === "lake-lanier";
  const where = lake ? `on ${place}` : `in ${place}, GA`;
  const homes = words.homes(where, lake);
  const name = words.title(lake ? `${where}, GA` : where);
  return {
    title: `${name} | ${site.name}`,
    name,
    description: `See active homes for sale ${homes}${words.descriptionEnd ?? ""}. ${CALL}`,
    h1: (count) =>
      `${formatNumber(count)} ${words.heading(count === 1 ? "Home" : "Homes")} for Sale ${where}`,
    answer: (count, updated) => `${opening(count, homes, updated)} ${words.detail(count === 1)}`,
    notes: [
      ...(facet.feature === "no-hoa" ? [HOA_NOTE] : []),
      ...(lake ? [LAKE_NOTE] : []),
      ...(facet.place === "braselton" ? [BRASELTON_NOTE] : []),
    ],
    about: words.about,
    label: words.label,
    crumb: words.label,
  };
}

function schoolCopy({ name: school }: SchoolFacet): FacetCopy {
  const name = `Homes Zoned for ${school}`;
  return {
    title: `${name} | ${site.name}`,
    name,
    description: `See active homes for sale in the ${school} attendance zone, from Georgia MLS listings. ${CALL}`,
    h1: (count) =>
      `${formatNumber(count)} ${count === 1 ? "Home" : "Homes"} for Sale Zoned for ${school}`,
    answer: (count, updated) =>
      `${opening(count, `zoned for ${school}`, updated)} ${count === 1 ? "The home below is" : "Every home below is"} in the ${school} attendance zone, per its Georgia MLS listing. Zones can change, so confirm with the school district.`,
    notes: [SCHOOL_ZONE_NOTE],
    about: {
      heading: `About the ${school} attendance zone`,
      body: `The homes on this page are listed in the ${school} attendance zone, meaning the high school recorded on each Georgia MLS listing is ${school}. You may also see this described as "homes zoned for ${school}" or "homes in the ${school} zone." Each listing shows its school fields as the listing agent entered them.`,
    },
    label: `${school} attendance zone`,
    crumb: school,
  };
}

export function facetCopy(facet: Facet): FacetCopy {
  return facet.kind === "feature" ? featureCopy(facet) : schoolCopy(facet);
}
