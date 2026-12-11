import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "@/lib/env";
import { GONE_TOKEN_HEADER, validGoneToken } from "@/lib/listings/gone-token";
import { GET } from "./route";

// The 410 handler with the page's fetch mocked: it serves the page's HTML unchanged with a
// 410, and an empty 410 when the page can't be had.

const SLUG = "1504-magnolia-ct-canon-ga-30520-17c6dgn";
// Non-ASCII on purpose: the bytes must come through as they are.
const HTML = "<!DOCTYPE html><html><body><h1>Page not found</h1><p>Canon — café</p></body></html>";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const call = (headers: Record<string, string> = {}, slug = SLUG, method = "GET") =>
  GET(new NextRequest(`http://localhost/listing-gone/${slug}`, { method, headers }), {
    params: Promise.resolve({ slug }),
  });

/** The URL and headers the page was fetched with. */
function pageRequest() {
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
}

describe("GET /listing-gone/[slug]", () => {
  it("serves the page's HTML unchanged, with a 410 and noindex", async () => {
    for (const method of ["GET", "HEAD"]) {
      fetchMock.mockClear();
      const res = await call({}, SLUG, method);
      expect(res.status).toBe(410);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.text()).toBe(HTML);
      expect(pageRequest().url).toBe(`http://localhost/listing-gone-view/${SLUG}`);
    }
  });

  it("fetches the page fresh, without following redirects", async () => {
    await call();
    const { init } = pageRequest();
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("passes on the visitor's cookie, language, browser, address and deployment bypass", async () => {
    const visitor = {
      cookie: "adams_preview=abc; _vercel_jwt=xyz",
      "accept-language": "en-US,en;q=0.9",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36",
      "x-forwarded-for": "203.0.113.9",
      "x-vercel-protection-bypass": "bypass-secret",
    };
    await call({ ...visitor, referer: "https://example.com/", "x-other": "1" });
    const { headers } = pageRequest();
    for (const [name, value] of Object.entries(visitor)) expect(headers.get(name), name).toBe(value);
    expect(headers.get("referer")).toBeNull();
    expect(headers.get("x-other")).toBeNull();
  });

  it("sends only the headers the visitor sent, plus the slug's token", async () => {
    await call();
    const { headers } = pageRequest();
    expect([...headers.keys()]).toEqual([GONE_TOKEN_HEADER]);
    const token = headers.get(GONE_TOKEN_HEADER);
    expect(validGoneToken(SLUG, token, env.BETTER_AUTH_SECRET)).toBe(true);
    expect(validGoneToken("royston-ga-30662-0abc123", token, env.BETTER_AUTH_SECRET)).toBe(false);
  });

  it("still answers 410, empty and noindex, when the fetch fails or the page isn't there", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failures: Array<() => Promise<Response>> = [
      async () => {
        throw new TypeError("fetch failed");
      },
      async () => new Response("oops", { status: 500 }),
      async () => new Response(null, { status: 404 }),
      async () => new Response(null, { status: 307, headers: { location: "/preview" } }),
      async () => new Response("Authentication Required", { status: 401 }),
    ];
    for (const failure of failures) {
      fetchMock.mockImplementationOnce(failure);
      const res = await call();
      expect(res.status).toBe(410);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.text()).toBe("");
    }
    expect(log).toHaveBeenCalledTimes(failures.length);
    log.mockRestore();
  });

  it("puts nothing that isn't a listing's slug in a URL", async () => {
    for (const slug of ["asdf", "..", "x%2F..%2Fapi"]) {
      const res = await call({}, slug);
      expect(res.status, slug).toBe(410);
      expect(await res.text(), slug).toBe("");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
