import { areaHref, areas, normalizeAreaName, townGuide } from "@/config/areas";
import { corridorGuide } from "@/config/corridor";
import { searchHref } from "@/lib/search/params";
import { guideForLocation } from "./match";

// Both link only to indexed guides (src/config/corridor.ts): a link to a noindex one would
// send visitors and crawlers from an indexed page to one we keep out of search.

/**
 * The area guide a town (name or slug) links to, or null when it has none: its own guide, or
 * the guide that covers it as a section (`cities`: Hoschton → Braselton). Lakes aren't towns.
 */
export function townGuideHref(town: string | null | undefined): string | null {
  if (!town) return null;
  const key = normalizeAreaName(town);
  const guide = corridorGuide(
    townGuide(town) ?? areas.find((a) => a.cities?.some((c) => normalizeAreaName(c) === key)),
  );
  return guide ? areaHref(guide) : null;
}

/**
 * Where a listing's town or neighborhood links: its area guide when we publish one
 * for that place in the listing's county (`guideForLocation`), otherwise a search
 * for the name. A "Jefferson" in Chatham County is not Jefferson, Jackson County.
 */
export function placeHref(place: string, county: string | null | undefined): string {
  const guide = corridorGuide(guideForLocation(null, place, county));
  return guide ? areaHref(guide) : searchHref({ q: place });
}
