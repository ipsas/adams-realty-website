import { z } from "zod";
import { CTA_POSITIONS, PAGE_CLASSES, REFERRER_CLASSES } from "@/lib/telemetry/tel-click";

/**
 * Counts one tap on a phone number (src/components/telemetry/tel-click-tracker.tsx), as one
 * JSON line in the server log. The line holds the three fixed words of the body and nothing
 * from the request around it (no IP address, user agent, cookie or page address), and nothing
 * is stored, so it needs no database and no outside service.
 */

const body = z.strictObject({
  page_class: z.enum(PAGE_CLASSES),
  cta_position: z.enum(CTA_POSITIONS),
  referrer_class: z.enum(REFERRER_CLASSES),
});

/** Several times the longest valid body. */
const MAX_BYTES = 512;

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

  console.info(JSON.stringify({ event: "tel_click", ...tap.data }));
  return reply(204);
}
