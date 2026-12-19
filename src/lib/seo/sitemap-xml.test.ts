import { describe, expect, it } from "vitest";
import { escapeXml, sitemapIndexXml, urlsetXml, xmlResponse } from "./sitemap-xml";

const XMLNS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

describe("urlsetXml", () => {
  it("writes each entry, with only the fields it has", () => {
    expect(
      urlsetXml([
        {
          url: "https://example.com/areas",
          lastModified: new Date("2026-12-19T10:30:00Z"),
          changeFrequency: "daily",
          priority: 0.7,
        },
        { url: "https://example.com/sell", lastModified: "2026-12-03" },
        { url: "https://example.com/about" },
      ]),
    ).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset ${XMLNS}>
<url>
<loc>https://example.com/areas</loc>
<lastmod>2026-12-19T10:30:00.000Z</lastmod>
<changefreq>daily</changefreq>
<priority>0.7</priority>
</url>
<url>
<loc>https://example.com/sell</loc>
<lastmod>2026-12-03</lastmod>
</url>
<url>
<loc>https://example.com/about</loc>
</url>
</urlset>
`,
    );
  });

  it("is a valid, empty urlset with no entries", () => {
    expect(urlsetXml([])).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset ${XMLNS}>\n</urlset>\n`,
    );
  });

  it("escapes XML's five special characters", () => {
    expect(escapeXml(`a&b<c>"d"'e'`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
    expect(urlsetXml([{ url: "https://example.com/x?a=1&b=<2>" }])).toContain(
      "<loc>https://example.com/x?a=1&amp;b=&lt;2&gt;</loc>",
    );
  });
});

it("sitemapIndexXml lists sitemaps, dated only when there is a date", () => {
  expect(
    sitemapIndexXml([
      { url: "https://example.com/sitemaps/sell.xml", lastModified: "2026-12-03" },
      { url: "https://example.com/sitemaps/guides.xml", lastModified: undefined },
    ]),
  ).toBe(
    `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex ${XMLNS}>
<sitemap>
<loc>https://example.com/sitemaps/sell.xml</loc>
<lastmod>2026-12-03</lastmod>
</sitemap>
<sitemap>
<loc>https://example.com/sitemaps/guides.xml</loc>
</sitemap>
</sitemapindex>
`,
  );
});

it("xmlResponse is UTF-8 XML, cached at the edge only when it may be", () => {
  const res = xmlResponse("<x/>", { cacheable: true });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/xml; charset=utf-8");
  expect(res.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=900");
  expect(xmlResponse("<x/>", { cacheable: false }).headers.get("cache-control")).toBe(
    "private, no-store",
  );
});
