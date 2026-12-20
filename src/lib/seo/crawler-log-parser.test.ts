import { describe, expect, it } from "vitest";
import {
  crawledClass,
  crawlerOf,
  crawlerReport,
  CRAWLERS,
  parseLog,
  parseLogLine,
  reportMarkdown,
} from "./crawler-log-parser";

const UA = {
  googlebot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/140.0.0.0 Safari/537.36",
  bingbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.0.0 Safari/537.36",
  gptbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot",
  person: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1",
};

const combined = (path: string, status: number, ua: string, time = "14/Dec/2026:10:30:00 +0000") =>
  `203.0.113.9 - - [${time}] "GET ${path} HTTP/1.1" ${status} 5123 "-" "${ua}"`;

describe("crawlerOf", () => {
  it.each([
    [UA.googlebot, "Googlebot"],
    ["Googlebot-Image/1.0", "Googlebot"],
    [UA.bingbot, "Bingbot"],
    [
      "Mozilla/5.0 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot",
      "OAI-SearchBot",
    ],
    ["Mozilla/5.0; compatible; ChatGPT-User/1.0; +https://openai.com/bot", "ChatGPT-User"],
    [UA.gptbot, "GPTBot"],
    [
      "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
      "PerplexityBot",
    ],
    [
      "Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
      "Perplexity-User",
    ],
    ["Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)", "ClaudeBot"],
    [
      "Mozilla/5.0 (Macintosh) Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
      "Applebot",
    ],
    ["DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)", "DuckAssistBot"],
  ])("%s", (ua, crawler) => {
    expect(crawlerOf(ua)).toBe(crawler);
  });

  it("is null for people, other robots and a missing user agent", () => {
    for (const ua of [UA.person, "AdsBot-Google (+http://www.google.com/adsbot.html)", "", null]) {
      expect(crawlerOf(ua)).toBeNull();
    }
    expect(crawlerOf("NotGPTBot/1.0")).toBeNull();
  });
});

describe("crawledClass", () => {
  it.each([
    ["/", "home"],
    ["/areas", "hub"],
    ["/areas/buford", "hub"],
    ["/areas/hall-county/", "hub"],
    ["/areas/jefferson", "guide"],
    ["/guides/lake-lanier-docks", "guide"],
    ["/areas/buford/no-hoa", "facet_feature"],
    ["/schools/buford-high-school", "facet_school"],
    ["/homes", "search"],
    ["/homes/1-oak-st", "listing"],
    ["/sell", "seller"],
    ["/sitemap.xml", "sitemap"],
    ["/sitemaps/sell.xml", "sitemap"],
    ["/homes/sitemap/0.xml", "sitemap"],
    ["/areas/sitemap.xml", "sitemap"],
    ["/robots.txt", "robots"],
    ["/about", "other"],
    ["/_next/static/x.js", "other"],
  ])("%s is %s", (path, expected) => {
    expect(crawledClass(path)).toBe(expected);
  });
});

describe("parseLogLine", () => {
  it("reads the Combined Log Format, without the query string", () => {
    expect(parseLogLine(combined("/homes?q=Buford", 200, UA.googlebot))).toEqual({
      path: "/homes",
      status: 200,
      userAgent: UA.googlebot,
      time: Date.UTC(2026, 11, 14, 10, 30),
      requestId: null,
    });
  });

  it("reads the Common Log Format, which has no user agent", () => {
    const line = '203.0.113.9 - - [14/Dec/2026:10:30:00 -0500] "GET /sell HTTP/1.1" 301 0';
    expect(parseLogLine(line)).toMatchObject({
      path: "/sell",
      status: 301,
      userAgent: null,
      time: Date.UTC(2026, 11, 14, 15, 30),
    });
  });

  it("reads an escaped quote inside a quoted field", () => {
    const line = combined("/", 200, String.raw`odd \"quoted\" GPTBot/1.3`);
    expect(crawlerOf(parseLogLine(line)?.userAgent)).toBe("GPTBot");
  });

  it("reads a Vercel log drain entry, by its request record", () => {
    const entry = {
      id: "1",
      source: "lambda",
      timestamp: 1_797_244_200_000,
      requestId: "iad1::abc",
      // The rewrite's target, not what was asked for.
      path: "/listing-gone/1-oak-st",
      statusCode: 200,
      proxy: {
        timestamp: 1_797_244_200_000,
        method: "GET",
        path: "/homes/1-oak-st?x=1",
        statusCode: 410,
        userAgent: [UA.bingbot],
        clientIp: "203.0.113.9",
      },
    };
    expect(parseLogLine(JSON.stringify(entry))).toEqual({
      path: "/homes/1-oak-st",
      status: 410,
      userAgent: UA.bingbot,
      time: 1_797_244_200_000,
      requestId: "iad1::abc",
    });
  });

  it("reads what `vercel logs requests --json` prints, each record inside its type", () => {
    const line = JSON.stringify({
      type: "request",
      data: {
        requestId: "iad1::def",
        timestamp: "2026-12-14T10:30:00.000Z",
        requestHostname: "adamsrealtyga.com",
        requestPath: "/areas/buford",
        httpStatus: 403,
        clientUserAgent: UA.gptbot,
      },
    });
    expect(parseLogLine(line)).toEqual({
      path: "/areas/buford",
      status: 403,
      userAgent: UA.gptbot,
      time: Date.UTC(2026, 11, 14, 10, 30),
      requestId: "iad1::def",
    });
    // Its last line.
    expect(parseLogLine(JSON.stringify({ type: "summary", data: { count: 1 } }))).toBeNull();
  });

  it("reads a Vercel dashboard export, whose paths start with the host", () => {
    const row = (requestPath: string) =>
      parseLogLine(
        JSON.stringify({
          TimeUTC: "2026-12-14 10:30:00",
          timestampInMs: 1_797_244_200_000,
          requestPath,
          responseStatusCode: 200,
          requestUserAgent: UA.googlebot,
        }),
      );
    expect(row("adamsrealtyga.com/areas/buford?x=1")).toMatchObject({
      path: "/areas/buford",
      status: 200,
      time: 1_797_244_200_000,
    });
    expect(row("adamsrealtyga.com")?.path).toBe("/");
    expect(row("preview-1.vercel.app/")?.path).toBe("/");
  });

  it("reads other JSON access logs' field names", () => {
    for (const entry of [
      { path: "/sell", status: 200, user_agent: UA.gptbot },
      { requestPath: "/sell", responseStatusCode: "200", requestUserAgent: UA.gptbot },
      { request_uri: "/sell?a=1", status: "200", http_user_agent: UA.gptbot },
      {
        request: { url: "https://adamsrealtyga.com/sell", headers: { "user-agent": UA.gptbot } },
        response: { status: 200 },
      },
    ]) {
      expect(parseLogLine(JSON.stringify(entry)), JSON.stringify(entry)).toMatchObject({
        path: "/sell",
        status: 200,
        userAgent: UA.gptbot,
      });
    }
  });

  it("is null for anything that isn't a request", () => {
    for (const line of [
      "",
      "  ▲ Next.js 16",
      "{not json",
      JSON.stringify({ message: "sync done", level: "info" }),
      JSON.stringify({ path: "/", statusCode: -1 }),
      '- - - [14/Dec/2026:10:30:00 +0000] "-" 400 0',
    ]) {
      expect(parseLogLine(line), line).toBeNull();
    }
  });
});

describe("parseLog", () => {
  it("reads mixed formats, and counts the lines it skips", () => {
    const log = [
      combined("/", 200, UA.googlebot),
      "",
      "ready in 300ms",
      JSON.stringify({ path: "/sell", status: 200, ua: UA.gptbot }),
    ].join("\r\n");
    const { entries, skipped } = parseLog(log);
    expect(entries.map((e) => e.path)).toEqual(["/", "/sell"]);
    expect(skipped).toBe(1);
  });

  it("reads one JSON array, however it is laid out", () => {
    const list = [{ path: "/", status: 200 }, { message: "hello" }];
    expect(parseLog(JSON.stringify(list, null, 2))).toMatchObject({
      entries: [{ path: "/" }],
      skipped: 1,
    });
  });

  it("is empty for an empty log", () => {
    expect(parseLog("\n")).toEqual({ entries: [], skipped: 0 });
  });
});

describe("crawlerReport", () => {
  const report = crawlerReport([
    [
      combined("/areas/buford/no-hoa", 200, UA.googlebot),
      combined("/areas/dacula/no-hoa", 301, UA.googlebot),
      combined("/homes/1-oak-st", 404, UA.googlebot, "19/Dec/2026:23:00:00 +0000"),
      combined("/homes/2-oak-st?x=1", 403, UA.gptbot),
      combined("/homes/2-oak-st", 403, UA.gptbot),
      combined("/robots.txt", 429, UA.gptbot),
      combined("/", 500, UA.bingbot),
      combined("/", 200, UA.person),
      "noise",
    ].join("\n"),
  ]);
  const of = (name: string) => report.crawlers.find((c) => c.crawler === name)!;

  it("groups hits by crawler, URL class and status class", () => {
    expect(report.requests).toBe(8);
    expect(report.skipped).toBe(1);
    expect(of("Googlebot")).toMatchObject({
      hits: 3,
      blocked: 0,
      statuses: { "2xx": 1, "3xx": 1, "4xx": 1, "5xx": 0 },
    });
    expect(of("Googlebot").classes.map((c) => [c.urlClass, c.hits])).toEqual([
      ["facet_feature", 2],
      ["listing", 1],
    ]);
    expect(of("Bingbot").statuses["5xx"]).toBe(1);
  });

  it("lists every crawler, so one that never came shows as 0", () => {
    expect(report.crawlers.map((c) => c.crawler)).toEqual([...CRAWLERS]);
    expect(of("ClaudeBot")).toMatchObject({ hits: 0, classes: [] });
  });

  it("flags refused requests (403 and 429), but not a 404", () => {
    expect(of("GPTBot")).toMatchObject({ hits: 3, blocked: 3 });
    expect(report.blocked).toEqual([
      { crawler: "GPTBot", status: 403, urlClass: "listing", path: "/homes/2-oak-st", hits: 2 },
      { crawler: "GPTBot", status: 429, urlClass: "robots", path: "/robots.txt", hits: 1 },
    ]);
  });

  it("gives the period the crawlers' requests cover", () => {
    expect(report.from).toBe("2026-12-14T10:30:00.000Z");
    expect(report.to).toBe("2026-12-19T23:00:00.000Z");
  });

  it("counts a request once, however many entries Vercel logs for it", () => {
    const entry = (source: string, requestId: string) =>
      JSON.stringify({
        source,
        requestId,
        proxy: { path: "/sell", statusCode: 200, userAgent: [UA.gptbot] },
      });
    const twice = crawlerReport([
      [entry("edge", "a"), entry("lambda", "a")].join("\n"),
      entry("edge", "b"),
    ]);
    expect(twice.requests).toBe(2);
    expect(twice.crawlers.find((c) => c.crawler === "GPTBot")!.hits).toBe(2);
  });

  it("keeps no IP address or query string", () => {
    expect(JSON.stringify(report)).not.toMatch(/203\.0\.113|\?x=1/);
  });
});

describe("reportMarkdown", () => {
  it("has a row per crawler and class, and the refused addresses", () => {
    const md = reportMarkdown(
      crawlerReport([
        [combined("/", 200, UA.googlebot), combined("/a|b`", 403, UA.gptbot)].join("\n"),
      ]),
    );
    expect(md).toContain("# Crawler report (2026-12-14 to 2026-12-14)");
    expect(md).toContain("| **Googlebot** | all | 1 | 1 | 0 | 0 | 0 | 0 |");
    expect(md).toContain("| Googlebot | home | 1 | 1 | 0 | 0 | 0 | 0 |");
    expect(md).toContain("| **ClaudeBot** | all | 0 | 0 | 0 | 0 | 0 | 0 |");
    expect(md).toContain("| GPTBot | 403 | other | `/a_b_` | 1 |");
  });

  it("says when nothing was refused", () => {
    expect(reportMarkdown(crawlerReport([combined("/", 200, UA.googlebot)]))).toContain(
      "## Blocked crawler requests\n\nNone.\n",
    );
  });
});

it("classes a path of thousands of slashes quickly", () => {
  const start = performance.now();
  expect(crawledClass(`/${"/".repeat(50_000)}a`)).toBe("other");
  expect(performance.now() - start).toBeLessThan(500);
});
