import { inArray, lt, sql } from "drizzle-orm";
import type { Executor } from "@/db";
import { listingMedia, listings, openHouses } from "@/db/schema";
import { listingAgentHiddenSql } from "@/lib/agents/hidden";
import { listingContact } from "./attribution-contact";
import { allowedPhotos } from "./visibility";

/**
 * The listing office's name from the mls_offices cache (filled after each sync
 * from the feed's Office resource), for listingOfficeLabel. A primary-key
 * lookup per row. Explicit "listings" ref: Drizzle renders select-field
 * columns unqualified.
 */
export function officeLookupName() {
  return sql<string | null>`(
    select mo.office_name from mls_offices mo
    where mo.office_mls_id = "listings"."list_office_mls_id"
  )`;
}

/**
 * Columns needed to render a listing card. One definition shared by search,
 * featured rows, saved homes and "similar homes", so cards look identical
 * everywhere.
 */
export const cardColumns = {
  id: listings.id,
  slug: listings.slug,
  // For the card's "Call about MLS #" button.
  mlsNumber: listings.mlsNumber,
  status: listings.status,
  transactionType: listings.transactionType,
  propertyType: listings.propertyType,
  listPrice: listings.listPrice,
  originalListPrice: listings.originalListPrice,
  closePrice: listings.closePrice,
  closeDate: listings.closeDate,
  listDate: listings.listDate,
  bedrooms: listings.bedrooms,
  bathrooms: listings.bathrooms,
  livingAreaSqft: listings.livingAreaSqft,
  lotSizeSqft: listings.lotSizeSqft,
  addressLine1: listings.addressLine1,
  unitNumber: listings.unitNumber,
  city: listings.city,
  state: listings.state,
  postalCode: listings.postalCode,
  neighborhood: listings.neighborhood,
  hideAddress: listings.hideAddress,
  latitude: listings.latitude,
  longitude: listings.longitude,
  primaryPhotoUrl: listings.primaryPhotoUrl,
  photoCount: listings.photoCount,
  isCompanyListing: listings.isCompanyListing,
  isFeatured: listings.isFeatured,
  listOfficeName: listings.listOfficeName,
  // IDX: the listing office when the feed sends no name (listingOfficeLabel).
  listOfficeMlsId: listings.listOfficeMlsId,
  officeLookupName: officeLookupName(),
  // IDX: the listing's own attribution contact, shown after the listing firm.
  attributionPhone: listings.attributionPhone,
  attributionEmail: listings.attributionEmail,
  // For the firm's fixed agent emails (displayAttributionEmail), by row id or MLS agent ID.
  listAgentId: listings.listAgentId,
  listAgentMlsId: sql<string | null>`(
    select a.mls_agent_id from agents a where a.id = "listings"."list_agent_id"
  )`,
  // A hidden agent's listing shows the office contact (listingContact). Only this flag: no name.
  listAgentHidden: listingAgentHiddenSql(),
  // For the all-in monthly estimate (quickMonthlyCost) on cards and rows.
  taxAnnualAmount: listings.taxAnnualAmount,
  hoaFee: listings.hoaFee,
  hoaFrequency: listings.hoaFrequency,
  hasVirtualTour: sql<boolean>`"listings"."virtual_tour_url" is not null`,
  removedAt: listings.removedAt,
  // Georgia MLS display rules (./visibility.ts).
  fromFeed: listings.fromFeed,
  idxHidden: listings.idxHidden,
  // Written with explicit aliases: Drizzle renders column references inside
  // select fields unqualified, which would make `listing_id = id` self-referential.
  nextOpenHouse: sql<Date | null>`(
    select min(oh.starts_at) from open_houses oh
    where oh.listing_id = "listings"."id" and oh.ends_at > now()
  )`.mapWith(openHouses.startsAt),
};

/** Base query for cards; callers add where/order/limit. */
export function selectCards(db: Executor) {
  return db.select(cardColumns).from(listings);
}

export type CardRow = Awaited<ReturnType<typeof selectCards>>[number];

export type ListingCardData = CardRow & { photos: string[] };

const CARD_PHOTOS = 5;

/**
 * Attaches the first few photo URLs to each card (for the swipeable card
 * carousel): none for a listing in a hidden status (a saved home that since
 * went off market), the primary one only for sold and off-market feed
 * listings (`allowedPhotos`).
 */
export async function withPhotos(db: Executor, rows: CardRow[]): Promise<ListingCardData[]> {
  if (!rows.length) return [];
  const media = await db
    .select({ listingId: listingMedia.listingId, url: listingMedia.url })
    .from(listingMedia)
    .where(
      sql`${inArray(
        listingMedia.listingId,
        rows.map((r) => r.id),
      )} and ${lt(listingMedia.sortOrder, CARD_PHOTOS)} and ${listingMedia.kind} = 'photo'`,
    )
    .orderBy(listingMedia.listingId, listingMedia.sortOrder);
  const byListing = new Map<string, string[]>();
  for (const m of media) {
    const list = byListing.get(m.listingId) ?? [];
    list.push(m.url);
    byListing.set(m.listingId, list);
  }
  return rows.map((r) => {
    const contact = listingContact(r);
    return {
      ...r,
      // A hidden agent's MLS agent ID can spell their name: not in the card data either.
      listAgentMlsId: r.listAgentHidden ? null : r.listAgentMlsId,
      attributionPhone: contact.phone,
      attributionEmail: contact.email,
      photos: allowedPhotos(
        r,
        byListing.get(r.id) ?? (r.primaryPhotoUrl ? [r.primaryPhotoUrl] : []),
      ),
    };
  });
}
