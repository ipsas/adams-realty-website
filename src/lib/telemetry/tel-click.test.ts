import { describe, expect, it } from "vitest";
import {
  classifyReferrer,
  ctaPosition,
  pageClass,
  type ReferrerClass,
  tapOf,
  visitReferrer,
} from "./tel-click";

describe("pageClass", () => {
  it.each([
    ["/", "home"],
    ["/areas", "hub"],
    ["/areas/buford", "hub"],
    ["/areas/buford/no-hoa", "facet_feature"],
    ["/schools/buford-high-school", "facet_school"],
    ["/homes", "search"],
    ["/homes/1-oak-st-buford-ga-30518-4lm6npq", "listing"],
    ["/sell", "seller"],
    ["/sell/buford", "seller"],
    ["/contact", "contact"],
    ["/about", "about"],
    ["/agents", "agents"],
    ["/agents/andrea-anderegg", "agents"],
    ["/privacy", "other"],
    ["/places", "other"],
    ["/sitemap.xml", "other"],
    ["/guides", "guide"],
    ["/guides/lake-lanier-shoreline-dock-permits", "guide"],
    ["/homes/a/b", "other"],
  ])("%s is %s", (path, expected) => {
    expect(pageClass(path)).toBe(expected);
  });

  it("ignores a trailing slash and a query", () => {
    expect(pageClass("/sell/")).toBe("seller");
    expect(pageClass("/homes?q=Buford")).toBe("search");
  });
});

describe("classifyReferrer", () => {
  it.each<[string, ReferrerClass]>([
    ["https://www.google.com/", "google"],
    ["https://google.co.uk/search?q=x", "google"],
    ["https://www.google.de/", "google"],
    ["https://www.google.com.mx/", "google"],
    ["https://news.google.com/", "google"],
    ["android-app://com.google.android.googlequicksearchbox/", "google"],
    ["https://www.bing.com/search?q=x", "bing"],
    ["https://bing.com/", "bing"],
    ["https://chatgpt.com/", "ai"],
    ["https://www.chatgpt.com/c/1", "ai"],
    ["https://perplexity.ai/", "ai"],
    ["https://www.perplexity.ai/search", "ai"],
    ["https://copilot.microsoft.com/", "ai"],
    ["https://eu.copilot.microsoft.com/", "ai"],
  ])("%s is %s", (referrer, expected) => {
    expect(classifyReferrer(referrer)).toBe(expected);
  });

  it.each([
    "",
    "not a url",
    "https://facebook.com/",
    // Google, but not its search.
    "https://mail.google.com/",
    "https://gemini.google.com/",
    "https://accounts.google.com/",
    "https://www.microsoft.com/",
    // Names that only look like the real ones.
    "https://google.com.example.net/",
    "https://notgoogle.com/",
    "https://mybing.com/",
    "https://chatgpt.com.example.net/",
    "https://notperplexity.ai/",
    "https://example.com/?from=https://www.google.com/",
  ])("%j is direct", (referrer) => {
    expect(classifyReferrer(referrer)).toBe("direct");
  });

  it("is direct with no referrer at all", () => {
    expect(classifyReferrer(null)).toBe("direct");
    expect(classifyReferrer(undefined)).toBe("direct");
  });
});

describe("visitReferrer", () => {
  const origin = "https://adamsrealtyga.com";

  it("keeps how the tab arrived when a page is opened from another of the site's", () => {
    expect(visitReferrer(`${origin}/areas/buford`, origin, "ai")).toBe("ai");
  });

  it("keeps it through a Google sign-in, which comes back from Google's own page", () => {
    expect(visitReferrer("https://accounts.google.com/", origin, "ai")).toBe("ai");
    expect(visitReferrer("https://accounts.google.com/", origin, null)).toBe("direct");
  });

  it("goes by the referrer when it is another site, or there is none", () => {
    expect(visitReferrer("https://www.bing.com/", origin, "ai")).toBe("bing");
    expect(visitReferrer("", origin, "google")).toBe("direct");
  });

  it("is direct when nothing valid was stored", () => {
    expect(visitReferrer(`${origin}/`, origin, null)).toBe("direct");
    expect(visitReferrer(`${origin}/`, origin, "facebook")).toBe("direct");
  });
});

describe("tapOf", () => {
  const OFFICE = "tel:+17062460053";

  it("records the page, the position and how the visit started, and nothing else", () => {
    expect(tapOf({ href: OFFICE, position: "price" }, "/homes/1-oak-st-1abcdef", "google")).toEqual(
      { page_class: "listing", cta_position: "price", referrer_class: "google" },
    );
  });

  it("counts the firm's own numbers without a position, as inline", () => {
    expect(tapOf({ href: OFFICE }, "/about", "direct")?.cta_position).toBe("inline");
    expect(tapOf({ href: "tel:+18505723287" }, "/terms", "direct")?.cta_position).toBe("inline");
    expect(ctaPosition("nonsense")).toBe("inline");
  });

  it("leaves out other organizations' numbers and the dashboard", () => {
    expect(tapOf({ href: "tel:711" }, "/accessibility", "direct")).toBeNull();
    expect(tapOf({ href: "tel:+18006699777" }, "/fair-housing", "direct")).toBeNull();
    expect(tapOf({ href: OFFICE, position: "card" }, "/dashboard/leads", "direct")).toBeNull();
    expect(tapOf({ href: OFFICE, position: "card" }, "/dashboard", "direct")).toBeNull();
  });
});
