/**
 * Tells IndexNow (Bing and the engines it shares with) about every page in the live sitemap,
 * e.g. once after a launch or a big change. The site pings changed listings itself after each
 * sync (src/lib/seo/indexnow-listings.ts), so this isn't a routine job.
 *
 *   npm run indexnow:bulk                   # dry run: reads the sitemap, lists what it would send
 *   npm run indexnow:bulk -- --live         # really sends it
 *   npm run indexnow:bulk -- --sitemap URL  # read another sitemap (only adamsrealtyga.com URLs are ever sent)
 *
 * It reads public pages only: no database and no credentials.
 */
import "dotenv/config";
import { INDEXNOW_BATCH, INDEXNOW_ORIGIN, indexNowUrls, pingIndexNow } from "@/lib/seo/indexnow";
import { readSitemapUrls } from "@/lib/seo/sitemap-reader";

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf("--sitemap");
  const sitemap = at < 0 ? `${INDEXNOW_ORIGIN}/sitemap.xml` : args[at + 1];
  const unknown = args.filter((a, i) => a !== "--live" && i !== at && (at < 0 || i !== at + 1));
  if (unknown.length || !sitemap || !URL.canParse(sitemap)) {
    console.error("Usage: npm run indexnow:bulk -- [--live] [--sitemap <url>]");
    process.exit(2);
  }

  const urls = indexNowUrls(await readSitemapUrls(sitemap));
  const requests = Math.ceil(urls.length / INDEXNOW_BATCH);
  console.info(`${sitemap}: ${urls.length} URLs, ${requests} request${requests === 1 ? "" : "s"}`);
  if (!args.includes("--live")) {
    for (const url of urls) console.info(url);
    console.info("Dry run: nothing was sent. Add --live to send these to IndexNow.");
    return;
  }
  const { sent, errors } = await pingIndexNow(urls, { live: true });
  console.info(`Sent ${sent} of ${urls.length} URLs.`);
  if (errors.length || sent < urls.length) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
