"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { clientIp } from "@/lib/anti-scraping";
import { isBotUserAgent } from "@/lib/bot-user-agent";
import { withinBurst } from "@/lib/burst-limit";
import { recordListingView } from "@/lib/listings/views";
import { canShowDetails } from "@/lib/listings/visibility";
import type { LimitWindow } from "@/lib/rate-limit-db";

const uuid = z.string().uuid();

/**
 * Views counted per client address (an IPv6 client by its /64): far above anyone browsing,
 * even from a shared address, so a script calling this can't pad the statistics.
 */
const VIEW_LIMITS: LimitWindow[] = [
  { name: "listing-view-ip:1m", limit: 60, ms: 60_000 },
  { name: "listing-view-ip:1h", limit: 600, ms: 3_600_000 },
];

/**
 * Counts one view of a listing page (Georgia MLS traffic statistics; see
 * src/lib/listings/views.ts). Called by the page's CountView once it is on
 * screen, so crawlers that don't run scripts, and link prefetches, don't count;
 * nor do robots that do (`isBotUserAgent`: headless and automated browsers),
 * nor views past a burst from one address (`VIEW_LIMITS`, which fails open).
 * Anonymous by design: nothing about the visitor is stored.
 */
export async function countListingView(listingId: string): Promise<void> {
  if (!uuid.safeParse(listingId).success) return;
  const h = await headers();
  if (isBotUserAgent(h.get("user-agent"))) return;
  const [[l], within] = await Promise.all([
    db
      .select({
        fromFeed: listings.fromFeed,
        status: listings.status,
        removedAt: listings.removedAt,
      })
      .from(listings)
      .where(eq(listings.id, listingId))
      .limit(1),
    withinBurst(db, clientIp(h), VIEW_LIMITS),
  ]);
  if (!within || !l || !canShowDetails(l)) return;
  await recordListingView(db, listingId);
}
