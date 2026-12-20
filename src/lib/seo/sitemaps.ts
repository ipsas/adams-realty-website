import type { MetadataRoute } from "next";
import { corridorAreas } from "@/config/corridor";
import { COPY_UPDATED } from "@/config/facet-copy";
import type { Facet } from "@/config/facets";
import { guides as buyerGuides, GUIDES_UPDATED } from "@/config/guides";
import { emptyStats, guideLastmod, latestLastmod, type AreaSummary } from "@/lib/areas/stats";
import { demoDataMode } from "@/lib/demo-mode";
import { env } from "@/lib/env";
import { guideHref } from "@/lib/guides/resolve";
import { listingIndexingMode } from "@/lib/listings/indexing";
import { listingSitemapUrl } from "@/lib/listings/sitemap-chunks";
import { loadOrNull } from "./load";

/**
 * What the sitemaps hold. /sitemap.xml is an index of one file per class of page
 * (/sitemaps/<class>.xml) and the listing chunks (/homes/sitemap/<id>.xml). Only pages we
 * want indexed are in one: no noindex guide, /places, listing outside the corridor or seller
 * page of a place with nothing for sale.
 *
 * Every <lastmod> is a real date (a page's copy date, or when the MLS data it shows last
 * changed); a page without one has none. Loads without a database, which is imported only
 * when needed. If it can't be reached, a file has what can be built without it and
 * `complete` is false, rather than a 500.
 */

export const SITEMAP_CLASSES = ["pages", "areas", "facets", "schools", "sell", "guides"] as const;
export type SitemapClass = (typeof SITEMAP_CLASSES)[number];

export type SitemapFile = {
  entries: MetadataRoute.Sitemap;
  /** False when the database couldn't be reached and something is left out or undated. */
  complete: boolean;
};

const whole = (entries: MetadataRoute.Sitemap): SitemapFile => ({ entries, complete: true });

/** The date /sell's markup (its JSON-LD) last changed. */
const SELL_UPDATED = "2026-12-19";

/** The date the /areas hub's own copy or markup last changed: its lastmod is never earlier. */
export const AREAS_HUB_UPDATED = "2026-12-19";

const load = <T>(what: string, query: () => Promise<T>) => loadOrNull(`sitemap: ${what}`, query);

/** The firm's own pages, /homes and the agents. Not /places, which is noindex, nor /sell (its own file). */
async function pages(): Promise<SitemapFile> {
  const base = env.NEXT_PUBLIC_SITE_URL;
  const firmPages: MetadataRoute.Sitemap = [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/contact`, changeFrequency: "yearly", priority: 0.5 },
    ...["fair-housing", "accessibility", "listing-corrections", "privacy", "terms"].map((page) => ({
      url: `${base}/${page}`,
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
  // Demo data (src/lib/demo-mode.ts): no search or agent pages (they list sample listings).
  if (demoDataMode()) return whole(firmPages);
  const team = await load("the agents", async () => {
    const { getSitemapAgents } = await import("@/lib/listings/sitemap-query");
    return getSitemapAgents();
  });
  return {
    entries: [
      ...firmPages,
      { url: `${base}/homes`, changeFrequency: "hourly", priority: 0.9 },
      { url: `${base}/agents`, changeFrequency: "monthly", priority: 0.6 },
      ...(team ?? []).map((a) => ({
        url: `${base}/agents/${a.slug}`,
        lastModified: a.updatedAt,
        priority: 0.5,
      })),
    ],
    complete: team !== null,
  };
}

/**
 * /areas and the corridor guides. Each guide's lastmod is the later of its copy date
 * (Area.updated) and the last change to a listing in it, as the page shows live listing
 * data; the index changes when any guide does, or when its own copy or markup does.
 */
async function areas(): Promise<SitemapFile> {
  // Demo data: the guides show sample listings and stats.
  if (demoDataMode()) return whole([]);
  const base = env.NEXT_PUBLIC_SITE_URL;
  const summaries = await load("the area guides", async () => {
    const { getCachedCorridorSummaries } = await import("@/lib/listings/cached");
    return getCachedCorridorSummaries();
  });
  const undated = (): AreaSummary[] => corridorAreas.map((area) => ({ area, stats: emptyStats() }));
  const guides = (summaries ?? undated()).map((s) => ({
    slug: s.area.slug,
    lastModified: guideLastmod(s),
  }));
  return {
    entries: [
      {
        url: `${base}/areas`,
        lastModified: latestLastmod([...guides.map((g) => g.lastModified), AREAS_HUB_UPDATED]),
        changeFrequency: "daily",
        priority: 0.7,
      },
      ...guides.map((g) => ({
        url: `${base}/areas/${g.slug}`,
        lastModified: g.lastModified,
        changeFrequency: "daily" as const,
        priority: 0.7,
      })),
    ],
    complete: summaries !== null,
  };
}

/**
 * The facet pages of one kind (/areas/{place}/{feature} or /schools/{school}) that may be
 * indexed right now (src/lib/facets). Each is dated, like a guide, by the later of its copy's
 * last change and its listings'.
 */
async function facetPages(kind: Facet["kind"]): Promise<SitemapFile> {
  // Demo data: the pages list sample listings.
  if (demoDataMode()) return whole([]);
  const base = env.NEXT_PUBLIC_SITE_URL;
  const indexed = await load(`the ${kind} pages`, async () => {
    const { getIndexedFacets } = await import("@/lib/facets/pages");
    return getIndexedFacets();
  });
  return {
    entries: (indexed ?? [])
      .filter(({ facet }) => facet.kind === kind)
      .map(({ facet, lastModified }) => ({
        url: `${base}${facet.path}`,
        lastModified: latestLastmod([COPY_UPDATED, ...(lastModified ? [lastModified] : [])]),
        changeFrequency: "daily" as const,
        priority: 0.6,
      })),
    complete: indexed !== null,
  };
}

/**
 * /sell, and the seller pages of the places with homes for sale (src/lib/sell/snapshot.ts), each
 * dated by the later of its copy's last change and its listings'.
 */
async function sell(): Promise<SitemapFile> {
  const base = env.NEXT_PUBLIC_SITE_URL;
  const firmPage: MetadataRoute.Sitemap[number] = {
    url: `${base}/sell`,
    lastModified: SELL_UPDATED,
    changeFrequency: "monthly",
    priority: 0.6,
  };
  // Demo data: the places' pages show sample listings.
  if (demoDataMode()) return whole([firmPage]);
  const snapshots = await load("the seller pages", async () => {
    const { getSellSnapshots } = await import("@/lib/sell/snapshot");
    return getSellSnapshots();
  });
  return {
    entries: [
      firmPage,
      ...(snapshots ?? [])
        .filter((s) => s.indexable)
        .map((s) => ({
          url: `${base}/sell/${s.slug}`,
          lastModified: s.lastModified,
          changeFrequency: "daily" as const,
          priority: 0.6,
        })),
    ],
    complete: snapshots !== null,
  };
}

/** /guides and the buyer guides, dated by their copy: they show no listing data. */
async function guides(): Promise<SitemapFile> {
  return whole(
    ["/guides", ...buyerGuides.map(guideHref)].map((path) => ({
      url: `${env.NEXT_PUBLIC_SITE_URL}${path}`,
      lastModified: GUIDES_UPDATED,
      changeFrequency: "monthly",
      priority: 0.6,
    })),
  );
}

const BUILDERS: Record<SitemapClass, () => Promise<SitemapFile>> = {
  pages,
  areas,
  facets: () => facetPages("feature"),
  schools: () => facetPages("school"),
  sell,
  guides,
};

export function isSitemapClass(name: string): name is SitemapClass {
  return (SITEMAP_CLASSES as readonly string[]).includes(name);
}

export function sitemapFile(name: SitemapClass): Promise<SitemapFile> {
  return BUILDERS[name]();
}

/**
 * The index: each class's file, then the listing chunks that hold any listings. A file's
 * lastmod is its newest entry's. In demo mode only the files with the firm's own pages.
 */
export async function sitemapIndex(): Promise<SitemapFile> {
  const base = env.NEXT_PUBLIC_SITE_URL;
  const demo = demoDataMode();
  const classes = demo ? (["pages", "sell", "guides"] as const) : SITEMAP_CLASSES;
  const [files, chunks] = await Promise.all([
    Promise.all(classes.map(sitemapFile)),
    demo || listingIndexingMode() === "none"
      ? []
      : load("the listing chunks", async () => {
          const { getListingSitemapChunks } = await import("@/lib/listings/sitemap-query");
          return getListingSitemapChunks();
        }),
  ]);
  return {
    entries: [
      ...classes.map((name, i) => ({
        url: `${base}/sitemaps/${name}.xml`,
        lastModified: latestLastmod(files[i].entries.flatMap((e) => e.lastModified ?? [])),
      })),
      ...(chunks ?? []).map((c) => ({
        url: listingSitemapUrl(base, c.id),
        lastModified: c.lastModified ?? undefined,
      })),
    ],
    complete: chunks !== null && files.every((f) => f.complete),
  };
}
