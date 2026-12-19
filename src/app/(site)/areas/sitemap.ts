import type { MetadataRoute } from "next";
import { sitemapFile } from "@/lib/seo/sitemaps";

// /areas/sitemap.xml, the corridor guides' old address: the same entries as
// /sitemaps/areas.xml, which /sitemap.xml lists. Rendered per request so demo-data mode is
// read at run time; demo mode never touches the database.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return (await sitemapFile("areas")).entries;
}
