import type { MetadataRoute } from "next";

/**
 * Sitemap XML for the Route Handlers that serve it (/sitemap.xml and /sitemaps/<class>.xml).
 * Next's own sitemap files can't write a <sitemapindex>. Pure and database-free.
 */

const XMLNS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

/** How long Vercel's edge may keep a sitemap: as long as the cached listing data (15 minutes). */
const EDGE_SECONDS = 900;

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** `  <tag>value</tag>`, or nothing for a value we don't have: a missing date is left out, never guessed. */
function element(tag: string, value: string | number | Date | undefined): string {
  if (value === undefined) return "";
  const text = value instanceof Date ? value.toISOString() : String(value);
  return `<${tag}>${escapeXml(text)}</${tag}>\n`;
}

/** A `<urlset>`; valid (and empty) with no entries. */
export function urlsetXml(entries: MetadataRoute.Sitemap): string {
  const urls = entries.map(
    (e) =>
      `<url>\n${element("loc", e.url)}${element("lastmod", e.lastModified)}` +
      `${element("changefreq", e.changeFrequency)}${element("priority", e.priority)}</url>\n`,
  );
  return `${DECLARATION}\n<urlset xmlns="${XMLNS}">\n${urls.join("")}</urlset>\n`;
}

/** A `<sitemapindex>` of other sitemaps. */
export function sitemapIndexXml(
  sitemaps: Pick<MetadataRoute.Sitemap[number], "url" | "lastModified">[],
): string {
  const items = sitemaps.map(
    (s) => `<sitemap>\n${element("loc", s.url)}${element("lastmod", s.lastModified)}</sitemap>\n`,
  );
  return `${DECLARATION}\n<sitemapindex xmlns="${XMLNS}">\n${items.join("")}</sitemapindex>\n`;
}

type Cacheable = {
  /** False for a response that mustn't outlive this request (partial, or behind the preview gate). */
  cacheable: boolean;
};

function fileResponse(body: string, type: string, { cacheable }: Cacheable): Response {
  return new Response(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Cache-Control": cacheable
        ? `public, max-age=0, s-maxage=${EDGE_SECONDS}`
        : "private, no-store",
    },
  });
}

export const xmlResponse = (xml: string, options: Cacheable) =>
  fileResponse(xml, "application/xml", options);

/** For /llms.txt and /llms-full.txt, which list the same pages. */
export const textResponse = (text: string, options: Cacheable) =>
  fileResponse(text, "text/plain", options);
