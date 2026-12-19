/**
 * Reads back every page URL from a site's sitemap, for scripts/indexnow-bulk.ts: the URLs the
 * live site really offers, with no database involved.
 */

const UNESCAPE: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

/** Every `<loc>` in a sitemap or sitemap index. */
export function sitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) =>
    m[1].replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => UNESCAPE[e]),
  );
}

async function fetchXml(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.text();
}

/**
 * The page URLs in the sitemap at `url`, or in all the sitemaps it lists, each once, in order.
 * Throws when any of them can't be read, rather than return part of the site.
 */
export async function readSitemapUrls(url: string): Promise<string[]> {
  const xml = await fetchXml(url);
  if (!/<sitemapindex[\s>]/.test(xml)) return [...new Set(sitemapLocs(xml))];
  const pages: string[] = [];
  for (const child of sitemapLocs(xml)) pages.push(...sitemapLocs(await fetchXml(child)));
  return [...new Set(pages)];
}
