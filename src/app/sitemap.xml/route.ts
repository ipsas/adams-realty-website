import { previewPassword } from "@/lib/preview-gate";
import { sitemapIndexXml, xmlResponse } from "@/lib/seo/sitemap-xml";
import { sitemapIndex } from "@/lib/seo/sitemaps";

// The sitemap index robots.txt points at (src/lib/seo/sitemaps.ts). A Route Handler because
// Next's sitemap.ts can't write a <sitemapindex>. Rendered per request, so a build never
// touches the database and demo-data mode is read at run time.
export const dynamic = "force-dynamic";

export async function GET() {
  const { entries, complete } = await sitemapIndex();
  return xmlResponse(sitemapIndexXml(entries), { cacheable: complete && !previewPassword() });
}
