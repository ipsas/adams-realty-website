import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { CORRIDOR_SLUGS } from "../src/config/corridor";
import { facets } from "../src/config/facets";

/**
 * robots.txt names one sitemap index, /sitemap.xml (src/lib/seo/sitemaps.ts): a file per class of
 * page, and the corridor's listings in /homes/sitemap/<id>.xml (src/lib/listings/sitemap-chunks.ts).
 */

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const path = (url: string) => new URL(url).pathname;

async function sitemapPaths(request: APIRequestContext, url: string) {
  const res = await request.get(url);
  expect(res.status(), url).toBe(200);
  expect(res.headers()["content-type"], url).toContain("xml");
  return locs(await res.text()).map(path);
}

async function firstCardPath(page: Page, search: string) {
  await page.goto(search);
  const href = await page.locator("article a[href^='/homes/']").first().getAttribute("href");
  expect(href).toMatch(/^\/homes\/[a-z0-9-]+$/);
  return href!;
}

/** The page's robots meta content, or null when it has none (indexable). */
async function robotsMeta(page: Page, url: string) {
  expect((await page.goto(url))?.status(), url).toBe(200);
  const meta = page.locator('meta[name="robots"]');
  return (await meta.count()) ? meta.first().getAttribute("content") : null;
}

test("robots.txt lists the sitemap index, and every sitemap in it opens", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const listed = [...robots.matchAll(/^Sitemap: (\S+)$/gm)].map((m) => path(m[1]));
  expect(listed).toEqual(["/sitemap.xml"]);
  const files = await sitemapPaths(request, "/sitemap.xml");
  expect(files.slice(0, 6)).toEqual(
    ["pages", "areas", "facets", "schools", "sell", "guides"].map((c) => `/sitemaps/${c}.xml`),
  );
  // The demo feed fits in the first listing chunk; empty ones aren't listed.
  expect(files.slice(6)).toEqual(["/homes/sitemap/0.xml"]);
  for (const file of files) await sitemapPaths(request, file);
  expect((await request.get("/homes/sitemap/1.xml")).status()).toBe(404);
});

test("the listing sitemap holds corridor homes for sale once each, and those pages are indexable", async ({
  page,
  request,
}) => {
  const all = await sitemapPaths(request, "/homes/sitemap/0.xml");
  expect(all.length).toBeGreaterThan(10);
  expect(new Set(all).size).toBe(all.length);
  for (const p of all) expect(p).toMatch(/^\/homes\/[a-z0-9-]+$/);

  const inside = await firstCardPath(page, "/homes?q=Gainesville");
  expect(all).toContain(inside);
  expect(await robotsMeta(page, inside)).toBeNull();
  // Sold homes, and homes anywhere else, aren't listed; their pages say noindex.
  for (const search of ["/homes?mode=sold", "/homes?q=Royston", "/homes?q=Savannah"]) {
    const outside = await firstCardPath(page, search);
    expect(all, search).not.toContain(outside);
    expect(await robotsMeta(page, outside), search).toBe("noindex, follow");
  }
});

test("only the corridor's guides are in the sitemap, on /areas and indexable", async ({
  page,
  request,
}) => {
  const guides = CORRIDOR_SLUGS.map((slug) => `/areas/${slug}`);
  const listed = await sitemapPaths(request, "/sitemaps/areas.xml");
  expect([...listed].sort()).toEqual(["/areas", ...guides].sort());

  await page.goto("/areas");
  const linked = await page
    .locator("main a[href^='/areas/']")
    .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("href")!))]);
  expect(linked.sort()).toEqual([...guides].sort());
  for (const guide of guides) expect(await robotsMeta(page, guide), guide).toBeNull();
  for (const other of ["/areas/royston", "/areas/lavonia", "/areas/hartwell", "/places"]) {
    expect(await robotsMeta(page, other), other).toBe("noindex, follow");
  }
});

test("the facet and school sitemaps hold exactly the facet pages that are indexable", async ({
  page,
  request,
}) => {
  const listed = [
    ...(await sitemapPaths(request, "/sitemaps/facets.xml")),
    ...(await sitemapPaths(request, "/sitemaps/schools.xml")),
  ];
  for (const { path: p } of facets) {
    expect(await robotsMeta(page, p), p).toBe(listed.includes(p) ? null : "noindex, follow");
    await expect(page.locator('link[rel="canonical"]'), p).toHaveAttribute(
      "href",
      new RegExp(`${p}$`),
    );
  }
  expect(listed.filter((p) => !facets.some((f) => f.path === p))).toEqual([]);
  // The seed has land in the corridor, so at least one is indexable; a query string undoes that.
  expect(listed.length).toBeGreaterThan(0);
  expect(await robotsMeta(page, `${listed[0]}?page=2`)).toBe("noindex, follow");
  for (const missing of [
    "/areas/royston/no-hoa",
    "/areas/sugar-hill/5-acres-plus",
    "/schools/other",
  ]) {
    expect((await request.get(missing)).status(), missing).toBe(404);
  }
});

test("the pages sitemap keeps pages and agents: no /places, guide or listing", async ({
  request,
}) => {
  const paths = await sitemapPaths(request, "/sitemaps/pages.xml");
  expect(paths).toContain("/homes");
  expect(paths.some((p) => /^\/agents\/[a-z0-9-]+$/.test(p))).toBe(true);
  expect(paths.filter((p) => /^\/(homes\/|areas|places)/.test(p))).toEqual([]);
});
