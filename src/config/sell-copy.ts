import { type CorridorSlug } from "@/config/corridor";
import { BRASELTON_NOTE, CALL, type FacetNote, LAKE_NOTE } from "@/config/facet-copy";
import { hubLink, NEARBY, placeWords } from "@/config/hub-copy";
import { site } from "@/config/site";
import type { PageLink } from "@/lib/facets/pages";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";

/**
 * The words on the nine seller pages (/sell/{place}), from the approved Step 9 copy. Titles
 * and descriptions never change with the feed; the answer paragraph carries the live count and
 * median list price. Change SELL_COPY_UPDATED with the wording: it dates the pages in the
 * sitemap.
 */

/** When this wording last changed (YYYY-MM-DD). */
export const SELL_COPY_UPDATED = "2026-12-19";

/** The place's live figures: its hub's count and median list price, and the last feed refresh. */
export type SellFigures = { count: number; medianListPrice: number | null; updated: Date | null };

export type SellCopy = {
  /** The whole <title>, ending "| Adams Realty". */
  title: string;
  description: string;
  h1: string;
  /** The page as its own breadcrumb. */
  crumb: string;
  /** The opening paragraph. Without a median list price it names none, and never a blank. */
  answer: (figures: SellFigures) => string;
  notes: FacetNote[];
  newest: { heading: string; intro: string };
  worth: { heading: string; body: string };
  /** The buyers' page for the same place. */
  hub: PageLink;
  nearby: PageLink[];
};

/** The page's one call to action, which dials the office. */
export const SELL_CTA = `Call ${site.phone} for a free comparative market analysis.`;

export const SELL_SNAPSHOT_LABELS = {
  count: "Active homes for sale",
  medianListPrice: "Median list price",
  updated: "Updated",
} as const;

export const SELL_NEARBY_HEADING = "Selling in a nearby area?";

export const SELL_STEPS = {
  heading: "How listing with a Georgia MLS broker works",
  steps: [
    {
      title: "Pricing.",
      text: `An ${site.name} agent prepares a comparative market analysis and talks through a list price with you. You decide the price.`,
    },
    {
      title: "Listing agreement.",
      text: `You sign a listing agreement with ${site.name} that sets out the terms, the list price and the services.`,
    },
    {
      title: "Georgia MLS entry.",
      text: `Your home is entered in Georgia MLS, where other agents can see it. Through IDX, listing data is also shared with many real estate websites, and ${site.name} can market it in other ways you agree on.`,
    },
    {
      title: "Showings.",
      text: "Buyers and their agents schedule showings. Your agent gathers feedback and keeps you updated.",
    },
    {
      title: "Offers.",
      text: "Offers come to you through your agent. You can accept, decline or counter, and your agent explains the terms of each offer.",
    },
    {
      title: "Contract to close.",
      text: "Once you accept an offer, the contract sets the inspections, financing and other steps, and the closing attorney handles the closing.",
    },
  ],
  end: "Every sale is different, so your agent will walk you through timing and next steps for your home.",
} as const;

function answer(where: string, { count, medianListPrice, updated }: SellFigures): string {
  const one = count === 1;
  const known = count > 0 && !!medianListPrice;
  const figures = [
    `there ${one ? "is" : "are"} ${formatNumber(count)} active ${one ? "home" : "homes"} for sale there${
      known ? ` with a median list price of ${formatPrice(medianListPrice)}` : ""
    }`,
    ...(updated ? [`updated ${formatDate(updated)}`] : []),
    `and you can call ${site.phone} for a comparative market analysis.`,
  ].join(", ");
  // With nothing for sale there are no listings to compare a home with.
  const compare = count === 0 ? "with" : `with ${one ? "that listing" : "those listings"} and with`;
  return `${site.name} can help you sell ${where}: ${figures} An agent can compare your home ${compare} recent comparable sales to help you set a price.`;
}

/** A seller page as a link from another: "Selling a home in Buford, GA". */
export function sellLink(slug: CorridorSlug): PageLink {
  const { full } = placeWords(slug);
  return {
    href: `/sell/${slug}`,
    label: slug === "lake-lanier" ? `Selling a ${full} home` : `Selling a home in ${full}`,
  };
}

const LAKE_WORTH =
  "On Lake Lanier, water frontage, water depth and dock permits can also make a big difference, so an agent will look at those details with you.";

export function sellCopy(slug: CorridorSlug): SellCopy {
  const { name, where } = placeWords(slug);
  const lake = slug === "lake-lanier";
  return {
    title: `Sell Your Home ${where} | ${site.name}`,
    description: `Selling ${where}? Get a comparative market analysis from an ${site.name} agent. ${CALL}`,
    h1: lake ? `Sell Your ${name} Home` : `Sell Your Home ${where}`,
    crumb: name,
    answer: (figures) => answer(where, figures),
    notes: [...(lake ? [LAKE_NOTE] : []), ...(slug === "braselton" ? [BRASELTON_NOTE] : [])],
    newest: {
      heading: `Newest listings ${where}`,
      intro: `These are the most recent active listings ${where}, from the Georgia MLS feed.`,
    },
    worth: {
      heading: `What is my home worth ${where}?`,
      body: `A comparative market analysis, or CMA, looks at what similar homes ${where} are listed for now and what comparable homes have sold for in the past. The active listings on this site show your current competition from the Georgia MLS feed. For recent comparable sales, an ${site.name} broker looks them up directly in Georgia MLS, because this website does not show market-wide sales. Your home's condition, lot size, layout and upgrades also affect value, and two homes on the same street can be priced differently because of them. Automated online estimates use broad data and often miss those local details, so treat them as a starting point, not a price.${lake ? ` ${LAKE_WORTH}` : ""}`,
    },
    hub: hubLink(slug),
    nearby: NEARBY[slug].map(sellLink),
  };
}
