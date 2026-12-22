import { z } from "zod";
import { db } from "@/db";
import { clientIp } from "@/lib/anti-scraping";
import { isBotUserAgent } from "@/lib/bot-user-agent";
import { withinBurst } from "@/lib/burst-limit";
import type { LimitWindow } from "@/lib/rate-limit-db";
import { CTA_POSITIONS, PAGE_CLASSES, REFERRER_CLASSES } from "@/lib/telemetry/tel-click";

/**
 * Counts one tap on a phone number (src/components/telemetry/tel-click-tracker.tsx), as one
 * JSON line in the server log. The line holds the three fixed words of the body and nothing
 * from the request around it (no IP address, user agent, cookie or page address), and no tap
 * is stored, so it needs no outside service.
 *
 * Only people's taps count. A robot's (`isBotUserAgent`: crawlers, HTTP libraries, headless
 * and automated browsers, or no user agent at all) and taps past a burst from one address
 * (`TAP_LIMITS`, counted in Postgres's `rate_limits` by src/lib/burst-limit.ts) get the same
 * empty 204 and log nothing, so a script learns nothing. The burst count never stops a real
 * tap from being logged: if the database is away or slow, the tap is logged as before.
 */

const body = z.strictObject({
  page_class: z.enum(PAGE_CLASSES),
  cta_position: z.enum(CTA_POSITIONS),
  referrer_class: z.enum(REFERRER_CLASSES),
});

/** Several times the longest valid body. */
const MAX_BYTES = 512;

/**
 * Taps per client address (an IPv6 client by its /64, as for the forms): well above anyone
 * calling the office, even from a shared address.
 */
const TAP_LIMITS: LimitWindow[] = [
  { name: "tel-click-ip:1m", limit: 15, ms: 60_000 },
  { name: "tel-click-ip:1h", limit: 60, ms: 3_600_000 },
];

const reply = (status: number) =>
  new Response(null, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

export async function POST(request: Request) {
  // Browsers say where a request comes from: another site's page can't add counts.
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return reply(403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return reply(413);

  let json: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) return reply(413);
    json = JSON.parse(text);
  } catch {
    return reply(400);
  }
  const tap = body.safeParse(json);
  if (!tap.success) return reply(400);

  // Robots and bursts: the usual answer, and nothing logged.
  if (isBotUserAgent(request.headers.get("user-agent"))) return reply(204);
  if (!(await withinBurst(db, clientIp(request.headers), TAP_LIMITS))) return reply(204);

  console.info(JSON.stringify({ event: "tel_click", ...tap.data }));
  return reply(204);
}
