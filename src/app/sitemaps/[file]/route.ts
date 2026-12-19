import { previewPassword } from "@/lib/preview-gate";
import { urlsetXml, xmlResponse } from "@/lib/seo/sitemap-xml";
import { isSitemapClass, sitemapFile } from "@/lib/seo/sitemaps";

// /sitemaps/<class>.xml, one per class of page (src/lib/seo/sitemaps.ts); /sitemap.xml lists them.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: RouteContext<"/sitemaps/[file]">) {
  const name = /^([a-z]+)\.xml$/.exec((await ctx.params).file)?.[1];
  if (!name || !isSitemapClass(name)) return new Response("Not found", { status: 404 });
  const { entries, complete } = await sitemapFile(name);
  return xmlResponse(urlsetXml(entries), { cacheable: complete && !previewPassword() });
}
