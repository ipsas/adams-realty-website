import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";

// (Outside src/app so Next never mistakes it for a route file.)
const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "PerplexityBot",
  "Perplexity-User",
  "ClaudeBot",
  "Applebot",
  "DuckAssistBot",
];

type Rule = { userAgent?: string | string[]; allow?: unknown; disallow?: string | string[] };
const groups = () => [robots().rules].flat() as Rule[];

/** The one group that names a crawler (a crawler obeys only that one, or `*` if none does). */
function groupFor(bot: string): Rule {
  const named = groups().filter((g) => [g.userAgent].flat().includes(bot));
  expect(named, bot).toHaveLength(1);
  return named[0];
}

/** Whether a robots.txt path pattern (with `*`) matches. */
function matches(rule: string, path: string): boolean {
  const pattern = rule
    .split("*")
    .map((part) => part.replace(/[.?+^$()[\]{}|\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}`).test(path);
}

/** Google's rule: the longest match wins, and allow wins a tie. */
function allowed(bot: string, path: string): boolean {
  const { allow, disallow } = groupFor(bot);
  const longest = (rules: unknown) =>
    Math.max(
      -1,
      ...([rules].flat() as string[]).filter((r) => matches(r, path)).map((r) => r.length),
    );
  return longest(allow) >= longest(disallow);
}

beforeEach(() => {
  vi.stubEnv("PREVIEW_PASSWORD", "");
  vi.stubEnv("DEMO_DATA_MODE", "off");
});
afterEach(() => vi.unstubAllEnvs());

describe("robots.txt on the live site", () => {
  it("allows each named search and AI crawler, and everyone else", () => {
    for (const bot of [...BOTS, "*"]) expect(groupFor(bot).allow, bot).toBe("/");
    expect(groups().flatMap((g) => [g.userAgent].flat())).toEqual([...BOTS, "*"]);
  });

  it("keeps every one of them off the private pages and the search variants", () => {
    for (const bot of [...BOTS, "*"]) {
      expect(groupFor(bot).disallow, bot).toEqual([
        "/dashboard",
        "/api/",
        "/saved",
        "/account",
        "/sign-in",
        "/sign-up",
        "/homes?*",
        "/*?sort=*",
        "/*?page=*",
      ]);
    }
  });

  it("blocks filtered searches but not /homes, a listing, a guide or a sitemap", () => {
    for (const bot of ["Googlebot", "*"]) {
      for (const path of [
        "/",
        "/homes",
        "/homes/12-main-st-gainesville-ga-1",
        "/homes/sitemap/0.xml",
        "/areas/gainesville",
        "/sitemap.xml",
        "/sitemaps/areas.xml",
        "/sell",
      ]) {
        expect(allowed(bot, path), path).toBe(true);
      }
      for (const path of [
        "/homes?q=Royston",
        "/areas/buford?sort=price",
        "/places?page=2",
        "/dashboard",
        "/api/cron/sync",
        "/saved",
      ]) {
        expect(allowed(bot, path), path).toBe(false);
      }
    }
  });

  it("points at the sitemap index, and only that", () => {
    expect(robots().sitemap).toBe(`${base}/sitemap.xml`);
  });
});

it("demo-data mode keeps every crawler off the sample pages, named or not", () => {
  vi.stubEnv("DEMO_DATA_MODE", "on");
  expect(groups()).toHaveLength(1);
  expect(groups()[0].userAgent).toBe("*");
  expect(groups()[0].disallow).toEqual(
    expect.arrayContaining([
      "/homes",
      "/areas",
      "/schools",
      "/places",
      "/agents",
      "/dashboard",
      "/api/",
    ]),
  );
  expect(robots().sitemap).toBe(`${base}/sitemap.xml`);
});

it("the preview gate disallows everything, for everyone, and lists no sitemap", () => {
  vi.stubEnv("PREVIEW_PASSWORD", "a-long-enough-password");
  expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
});
