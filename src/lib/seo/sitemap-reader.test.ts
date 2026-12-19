import { afterEach, describe, expect, it, vi } from "vitest";
import { readSitemapUrls, sitemapLocs } from "./sitemap-reader";
import { sitemapIndexXml, urlsetXml } from "./sitemap-xml";

const fetchMock = vi.fn<(url: string) => Promise<Response>>();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockReset());

const O = "https://example.com";
const serve = (pages: Record<string, string>) =>
  fetchMock.mockImplementation(async (url) =>
    pages[url] === undefined ? new Response("", { status: 500 }) : new Response(pages[url]),
  );

it("reads back what sitemap-xml.ts writes, unescaped", () => {
  const url = `${O}/x?a=1&b=2&c='"<>&amp;`;
  expect(sitemapLocs(urlsetXml([{ url }, { url: `${O}/y` }]))).toEqual([url, `${O}/y`]);
});

describe("readSitemapUrls", () => {
  it("collects the pages of every sitemap an index lists, each once", async () => {
    serve({
      [`${O}/sitemap.xml`]: sitemapIndexXml([{ url: `${O}/a.xml` }, { url: `${O}/b.xml` }]),
      [`${O}/a.xml`]: urlsetXml([{ url: `${O}/1` }, { url: `${O}/2` }]),
      [`${O}/b.xml`]: urlsetXml([{ url: `${O}/2` }, { url: `${O}/3` }]),
    });
    expect(await readSitemapUrls(`${O}/sitemap.xml`)).toEqual([`${O}/1`, `${O}/2`, `${O}/3`]);
  });

  it("reads a single sitemap too", async () => {
    serve({ [`${O}/a.xml`]: urlsetXml([{ url: `${O}/1` }]) });
    expect(await readSitemapUrls(`${O}/a.xml`)).toEqual([`${O}/1`]);
  });

  it("fails rather than return part of the site", async () => {
    serve({ [`${O}/sitemap.xml`]: sitemapIndexXml([{ url: `${O}/gone.xml` }]) });
    await expect(readSitemapUrls(`${O}/sitemap.xml`)).rejects.toThrow(
      `${O}/gone.xml answered HTTP 500`,
    );
  });
});
