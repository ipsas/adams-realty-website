import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Nothing here may reach the network: fetch is a mock throughout.
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
vi.stubGlobal("fetch", fetchMock);
const error = vi.spyOn(console, "error").mockImplementation(() => {});

const ORIGIN = "https://adamsrealtyga.com";
const KEY = "8011404b51c5844e7d61b91ea94f40a0";

/** The module as a deployment with this environment loads it (`env` is parsed once). */
async function load(vars: Record<string, string | undefined> = {}) {
  vi.resetModules();
  const live = {
    VERCEL_ENV: "production",
    NEXT_PUBLIC_SITE_URL: ORIGIN,
    PREVIEW_PASSWORD: "",
    DEMO_DATA_MODE: "off",
    INDEXNOW_KEY: "",
  };
  for (const [k, v] of Object.entries({ ...live, ...vars })) vi.stubEnv(k, v);
  return import("./indexnow");
}
const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(null, { status: 200 }));
  error.mockClear();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => vi.unstubAllGlobals());

describe("the key", () => {
  it("is the one whose file is in public/", async () => {
    const { INDEXNOW_KEY } = await load();
    expect(INDEXNOW_KEY).toBe(KEY);
    expect(readFileSync(`public/${KEY}.txt`, "utf8").trim()).toBe(KEY);
  });

  it("can be replaced by INDEXNOW_KEY", async () => {
    const { pingIndexNow } = await load({ INDEXNOW_KEY: "abcdef0123456789" });
    await pingIndexNow([`${ORIGIN}/sell`]);
    expect(sentBody()).toMatchObject({
      key: "abcdef0123456789",
      keyLocation: `${ORIGIN}/abcdef0123456789.txt`,
    });
  });
});

describe("the production gate", () => {
  it.each([
    ["a preview deployment", { VERCEL_ENV: "preview" }],
    ["a development deployment", { VERCEL_ENV: "development" }],
    ["a local run", { VERCEL_ENV: undefined }],
    ["another domain", { NEXT_PUBLIC_SITE_URL: "https://adams-realty.vercel.app" }],
    ["the www domain", { NEXT_PUBLIC_SITE_URL: "https://www.adamsrealtyga.com" }],
    ["the http origin", { NEXT_PUBLIC_SITE_URL: "http://adamsrealtyga.com" }],
    ["the preview gate", { PREVIEW_PASSWORD: "a-long-enough-password" }],
    ["demo data", { DEMO_DATA_MODE: "on" }],
  ])("sends nothing from %s", async (_name, vars) => {
    const { indexNowEnabled, pingCountChanges, pingIndexNow } = await load(vars);
    expect(indexNowEnabled()).toBe(false);
    const skipped = { sent: 0, skipped: "not-production", errors: [] };
    expect(await pingIndexNow([`${ORIGIN}/sell`])).toEqual(skipped);
    expect(await pingCountChanges(["/areas/gainesville"])).toEqual(skipped);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("opens for the bulk script's --live, and only with it", async () => {
    const { pingIndexNow } = await load({ VERCEL_ENV: undefined });
    expect((await pingIndexNow([`${ORIGIN}/sell`], { live: true })).sent).toBe(1);
    expect((await pingIndexNow([`${ORIGIN}/sell`], { live: false })).sent).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("pingIndexNow on the live site", () => {
  it("POSTs the URLs with the key and where to check it", async () => {
    const { pingIndexNow } = await load();
    const urls = [`${ORIGIN}/homes/1-main-st`, `${ORIGIN}/areas/gainesville`];
    expect(await pingIndexNow(urls)).toEqual({ sent: 2, errors: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json; charset=utf-8" });
    expect(sentBody()).toEqual({
      host: "adamsrealtyga.com",
      key: KEY,
      keyLocation: `${ORIGIN}/${KEY}.txt`,
      urlList: urls,
    });
  });

  it("sends each page once, without a trailing slash or fragment", async () => {
    const { pingIndexNow } = await load();
    await pingIndexNow([
      `${ORIGIN}/sell`,
      `${ORIGIN}/sell/`,
      `${ORIGIN}/sell#form`,
      ORIGIN,
      `${ORIGIN}/`,
    ]);
    expect(sentBody().urlList).toEqual([`${ORIGIN}/sell`, `${ORIGIN}/`]);
  });

  it("drops what isn't on the site", async () => {
    const { pingIndexNow } = await load();
    const others = [
      "https://example.com/x",
      "//example.com/x",
      "http://localhost:3000/sell",
      "http://[bad",
    ];
    expect(await pingIndexNow(others)).toEqual({ sent: 0, skipped: "no-urls", errors: [] });
    expect(await pingIndexNow([])).toEqual({ sent: 0, skipped: "no-urls", errors: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends at most 10,000 URLs a request", async () => {
    const { pingIndexNow } = await load();
    const urls = Array.from({ length: 20_001 }, (_, i) => `${ORIGIN}/homes/${i}`);
    expect(await pingIndexNow([...urls, ...urls])).toEqual({ sent: 20_001, errors: [] });
    expect(fetchMock.mock.calls.map((_, i) => sentBody(i).urlList.length)).toEqual([
      10_000, 10_000, 1,
    ]);
    expect(sentBody(2).urlList).toEqual([`${ORIGIN}/homes/20000`]);
  });

  it("never throws: a failed request is logged and returned, and the next still goes", async () => {
    const { pingIndexNow } = await load();
    const urls = Array.from({ length: 20_001 }, (_, i) => `${ORIGIN}/homes/${i}`);
    fetchMock
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect(await pingIndexNow(urls)).toEqual({
      sent: 1,
      errors: ["network down for 10000 URLs", "HTTP 429 for 10000 URLs"],
    });
    expect(error).toHaveBeenCalledTimes(2);
  });
});

it("pingCountChanges takes the paths of pages whose listing count changed", async () => {
  const { pingCountChanges } = await load();
  await pingCountChanges(["/areas/gainesville/no-hoa", "/schools/some-school/"]);
  expect(sentBody().urlList).toEqual([
    `${ORIGIN}/areas/gainesville/no-hoa`,
    `${ORIGIN}/schools/some-school`,
  ]);
});
