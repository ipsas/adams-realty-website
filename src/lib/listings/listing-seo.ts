/**
 * A listing page's title, meta description, and RealEstateListing and BreadcrumbList JSON-LD
 * (/homes/[slug]).
 * Pure: built only from the listing's own facts and the existing formatters, so every
 * "missing fact" case is unit-tested (listing-seo.test.ts).
 */
import { areaHref } from "@/config/areas";
import { corridorGuide, namesUnpromotedPlace } from "@/config/corridor";
import { site } from "@/config/site";
import { guideForLocation } from "@/lib/areas/match";
import {
  formatBaths,
  formatFullAddress,
  formatNumber,
  formatPrice,
  formatStreet,
  isNullLike,
  listingMetaDescription,
  PROPERTY_TYPE_LABELS,
} from "@/lib/format";
import {
  type FirmRef,
  firmRef,
  organizationId,
  type PostalAddress,
  websiteId,
} from "@/lib/json-ld";
import { redactAccessCodes } from "@/lib/listings/excluded-fields";
import { isBareLand } from "@/lib/listings/land";
import { isMarketState, normalizeState } from "@/lib/state-name";

export type ListingSeoInput = {
  addressLine1: string;
  unitNumber?: string | null;
  hideAddress?: boolean;
  city: string;
  state: string;
  postalCode: string | null;
  listPrice: number;
  bedrooms: number | null;
  bathrooms: number | null;
  livingAreaSqft: number | null;
  propertyType: string;
  description: string | null;
};

/** Longest title kept whole; longer ones drop " | Adams Realty", then the ZIP. */
export const LISTING_TITLE_MAX = 65;

/** Remarks shorter than this make a thin description; the listing's facts are used instead. */
export const MIN_REMARKS_LENGTH = 70;

/**
 * "123 Main St, Royston, GA 30662 – $250,000 | Adams Realty". Over 65 characters it drops
 * the brand, then the ZIP; still over, it is kept whole rather than cut mid-word.
 * A hidden address reads as the page heading does ("Address withheld by seller").
 */
export function listingTitle(l: ListingSeoInput): string {
  const place = `${formatStreet(l)}, ${l.city}, ${normalizeState(l.state)}`;
  const zip = l.postalCode?.trim();
  const price = formatPrice(l.listPrice);
  const brand = ` | ${site.name}`;
  const candidates = [
    `${place}${zip ? ` ${zip}` : ""} – ${price}${brand}`,
    `${place}${zip ? ` ${zip}` : ""} – ${price}`,
    `${place} – ${price}`,
  ];
  return candidates.find((t) => t.length <= LISTING_TITLE_MAX) ?? candidates[2];
}

/**
 * The MLS remarks (access codes redacted) when they say enough; otherwise
 * "3 bed, 2 bath single-family home in Royston, GA – 1,850 sq ft, listed at $250,000.",
 * leaving out only the facts the listing lacks.
 */
export function listingDescription(l: ListingSeoInput): string {
  const remarks = l.description ? redactAccessCodes(l.description).trim() : "";
  if (remarks.length >= MIN_REMARKS_LENGTH) return listingMetaDescription(remarks);
  const type = (PROPERTY_TYPE_LABELS[l.propertyType] ?? PROPERTY_TYPE_LABELS.other).toLowerCase();
  const text = [
    l.bedrooms ? `${l.bedrooms} bed, ` : "",
    l.bathrooms ? `${formatBaths(l.bathrooms)} bath ` : "",
    `${type} in ${l.city}, ${normalizeState(l.state)}`,
    l.livingAreaSqft ? ` – ${formatNumber(l.livingAreaSqft)} sq ft` : "",
    `, listed at ${formatPrice(l.listPrice)}.`,
  ].join("");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type ListingBreadcrumbInput = Pick<
  ListingSeoInput,
  "addressLine1" | "unitNumber" | "hideAddress" | "city" | "state"
> & { slug: string; county: string | null; neighborhood: string | null };

/** A crumb without `href` is plain text: it would link only to a noindex search or guide. */
export type Breadcrumb = { name: string; href?: string };

/** A town or neighborhood crumb, linked only when it has an indexed area guide. */
function placeCrumb(place: string, county: string | null): Breadcrumb {
  const guide = corridorGuide(guideForLocation(null, place, county));
  return guide ? { name: place, href: areaHref(guide) } : { name: place };
}

/**
 * The listing page's visible breadcrumb: Homes → the town (Georgia listings) → the
 * neighborhood (when it has one other than the town). The BreadcrumbList JSON-LD is
 * built from the same crumbs, keeping only the linked ones.
 */
export function listingBreadcrumbs(l: ListingBreadcrumbInput): Breadcrumb[] {
  const crumbs: Breadcrumb[] = [{ name: "Homes", href: "/homes" }];
  if (!isMarketState(l.state)) return crumbs;
  crumbs.push(placeCrumb(l.city, l.county));
  // Rows synced before the mapper dropped placeholders can still hold "None".
  const neighborhood = isNullLike(l.neighborhood) ? null : l.neighborhood;
  if (neighborhood && neighborhood !== l.city) {
    crumbs.push(placeCrumb(neighborhood, l.county));
  }
  return crumbs;
}

export type BreadcrumbListJsonLd = {
  "@context": "https://schema.org";
  "@type": "BreadcrumbList";
  "@id": string;
  itemListElement: { "@type": "ListItem"; position: number; name: string; item: string }[];
};

/**
 * The visible breadcrumb's linked crumbs (`listingBreadcrumbs`) with absolute URLs, then
 * the listing itself. Its @id is the one `listingJsonLd` points at.
 */
export function listingBreadcrumbJsonLd(
  l: ListingBreadcrumbInput,
  baseUrl: string,
): BreadcrumbListJsonLd {
  const base = baseUrl.replace(/\/+$/, "");
  const url = `${base}/homes/${l.slug}`;
  const crumbs = [
    ...listingBreadcrumbs(l).flatMap((c) =>
      c.href ? [{ name: c.name, item: `${base}${c.href}` }] : [],
    ),
    { name: formatStreet(l), item: url },
  ];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
  };
}

export type ListingJsonLdInput = ListingSeoInput & {
  slug: string;
  postalCode: string;
  status: string;
  listDate: string | null;
  yearBuilt: number | null;
  latitude: number | null;
  longitude: number | null;
};

export type RealEstateListingJsonLd = {
  "@context": "https://schema.org";
  "@type": "RealEstateListing";
  "@id": string;
  name: string;
  url: string;
  isPartOf: { "@id": string };
  publisher: { "@id": string };
  provider: FirmRef;
  breadcrumb: { "@id": string };
  datePosted?: string;
  description?: string;
  image: string[];
  offers: {
    "@type": "Offer";
    url: string;
    price: number;
    priceCurrency: "USD";
    availability: "https://schema.org/InStock" | "https://schema.org/SoldOut";
  };
  about: {
    "@type": "Place" | "Apartment" | "SingleFamilyResidence" | "House";
    address: PostalAddress;
    numberOfBedrooms?: number;
    numberOfBathroomsTotal?: number;
    floorSize?: { "@type": "QuantitativeValue"; value: number; unitCode: "FTK" };
    yearBuilt?: number;
    geo?: { "@type": "GeoCoordinates"; latitude: number; longitude: number };
  };
};

/**
 * The listing as a RealEstateListing, part of the site's WebSite and published by the firm.
 * The firm is only the page's publisher and provider (who to call about it): many listings are
 * other brokerages', so nothing here says it offers or sells the property. A hidden address
 * leaves out the street and coordinates.
 */
export function listingJsonLd(
  l: ListingJsonLdInput,
  media: readonly { kind: string; url: string }[],
  baseUrl: string,
): RealEstateListingJsonLd {
  const url = `${baseUrl.replace(/\/+$/, "")}/homes/${l.slug}`;
  const description = l.description ? redactAccessCodes(l.description) : undefined;
  // Bare land is a place, not a residence.
  const residenceType = isBareLand(l)
    ? "Place"
    : l.propertyType === "condo"
      ? "Apartment"
      : l.propertyType === "single_family"
        ? "SingleFamilyResidence"
        : "House";
  return {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    "@id": `${url}#listing`,
    name: formatFullAddress(l),
    url,
    isPartOf: { "@id": websiteId(baseUrl) },
    publisher: { "@id": organizationId(baseUrl) },
    provider: firmRef(baseUrl),
    breadcrumb: { "@id": `${url}#breadcrumb` },
    datePosted: l.listDate ?? undefined,
    description: description && namesUnpromotedPlace(description) ? undefined : description,
    image: media
      .filter((m) => m.kind === "photo")
      .slice(0, 8)
      .map((m) => m.url),
    offers: {
      "@type": "Offer",
      url,
      price: l.listPrice,
      priceCurrency: "USD",
      availability:
        l.status === "active" || l.status === "coming_soon"
          ? "https://schema.org/InStock"
          : "https://schema.org/SoldOut",
    },
    about: {
      "@type": residenceType,
      address: l.hideAddress
        ? {
            "@type": "PostalAddress",
            addressLocality: l.city,
            addressRegion: normalizeState(l.state),
            postalCode: l.postalCode,
            addressCountry: "US",
          }
        : {
            "@type": "PostalAddress",
            streetAddress: formatStreet(l),
            addressLocality: l.city,
            addressRegion: normalizeState(l.state),
            postalCode: l.postalCode,
            addressCountry: "US",
          },
      numberOfBedrooms: l.bedrooms ?? undefined,
      numberOfBathroomsTotal: l.bathrooms ?? undefined,
      floorSize: l.livingAreaSqft
        ? { "@type": "QuantitativeValue", value: l.livingAreaSqft, unitCode: "FTK" }
        : undefined,
      yearBuilt: l.yearBuilt ?? undefined,
      geo:
        l.latitude && l.longitude && !l.hideAddress
          ? { "@type": "GeoCoordinates", latitude: l.latitude, longitude: l.longitude }
          : undefined,
    },
  };
}
