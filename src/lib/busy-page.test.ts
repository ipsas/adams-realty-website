import { describe, expect, it, vi } from "vitest";
import { site } from "@/config/site";
import { busyPageHtml, retryHref, SHORT_WAIT_S, waitPhrase } from "./busy-page";

describe("the 429 page", () => {
  const html = busyPageHtml({ retryAfter: 45, pathname: "/homes", search: "?q=Royston&_rsc=abc" });

  it("is branded and friendly, with Try again, Back, sign-in and the office phone", () => {
    expect(html).toContain("<h1>One moment, please</h1>");
    expect(html).toContain(`<title>One moment, please | ${site.name}</title>`);
    expect(html).toContain('href="/homes?q=Royston" data-testid="busy-retry">Try again</a>');
    expect(html).toContain('data-testid="busy-back"');
    expect(html).toContain("history.back()");
    expect(html).toContain(`href="tel:+1${site.phone.replace(/\D/g, "")}"`);
    expect(html).toContain(site.phone);
    expect(html).toContain(`/sign-in?next=${encodeURIComponent("/homes?q=Royston")}`);
    expect(html).toContain("Please try again in a minute.");
    expect(html).toContain('<meta name="robots" content="noindex">');
  });

  it("for a long pause, says so and leads with signing in instead of a Try again that can't work", () => {
    const long = busyPageHtml({ retryAfter: 66_116, pathname: "/homes", search: "?q=Royston" });
    expect(long).toContain("<h1>Listings are paused for now</h1>");
    expect(long).toContain(`<title>Listings are paused for now | ${site.name}</title>`);
    expect(long).toContain("Listings open again here in about 18 hours.");
    expect(long).not.toContain("One moment");
    expect(long).not.toContain("for a moment");
    expect(long).not.toContain("busy-retry");
    expect(long).not.toContain("Try again");
    expect(long).toContain(
      `href="/sign-in?next=${encodeURIComponent("/homes?q=Royston")}" data-testid="busy-sign-in">Sign in to keep browsing</a>`,
    );
    expect(long).toContain(`href="/sign-up?next=${encodeURIComponent("/homes?q=Royston")}"`);
    expect(long).toContain('data-testid="busy-back"');
    expect(long).toContain(site.phone);
    // The boundary: a per-minute pause is short, an hourly one is long.
    expect(busyPageHtml({ retryAfter: SHORT_WAIT_S, pathname: "/homes", search: "" })).toContain(
      "busy-retry",
    );
    expect(
      busyPageHtml({ retryAfter: SHORT_WAIT_S + 1, pathname: "/homes", search: "" }),
    ).not.toContain("busy-retry");
    expect(SHORT_WAIT_S).toBeGreaterThanOrEqual(60);
  });

  it("doesn't tell a signed-in buyer to sign in, and names the allowance that ran out", () => {
    for (const retryAfter of [30, 5_000]) {
      const account = busyPageHtml({
        retryAfter,
        pathname: "/homes",
        search: "",
        busyFor: "account",
      });
      const members = busyPageHtml({
        retryAfter,
        pathname: "/homes",
        search: "",
        busyFor: "members",
      });
      for (const html of [account, members]) {
        expect(html).not.toContain("/sign-in");
        expect(html).not.toContain("/sign-up");
        expect(html).not.toContain("allowance of their own");
        expect(html).toContain('data-testid="busy-back"');
      }
      // Their own account's allowance...
      expect(account).toContain("page requests from your account");
      expect(account).not.toContain("shares one allowance");
      // ...or the one every buyer signed in on the connection shares: not "your account".
      expect(members).toContain("page requests from your internet connection");
      expect(members).toContain("Everyone signed in on this connection shares one allowance.");
      expect(members).not.toContain("your account");
    }
  });

  it("promises a signed-out visitor only what's true: signed-in buyers have their own allowance", () => {
    for (const retryAfter of [30, 5_000]) {
      const html = busyPageHtml({ retryAfter, pathname: "/homes", search: "" });
      expect(html).toContain("page requests from your internet connection");
      expect(html).toContain("allowance of their own");
      expect(html).not.toMatch(/aren&#39;t affected|can&#39;t lock|never/);
    }
  });

  it("follows the site's theme choice and the device setting, in both palettes", () => {
    expect(html).toContain('localStorage.getItem("ar:theme")');
    expect(html).toContain('@media (prefers-color-scheme: dark){:root:not([data-theme="light"])');
    expect(html).toContain(':root[data-theme="dark"]');
    expect(html).toMatch(/--canvas:#fbfaf7/);
    expect(html).toMatch(/--canvas:#0f1412/);
  });

  it("needs nothing from outside: no external scripts, styles or fonts", () => {
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+stylesheet/);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("escapes the address it links back to", () => {
    const evil = busyPageHtml({
      retryAfter: 5,
      pathname: "/homes",
      search: '?q="><script>x</script>',
    });
    expect(evil).not.toContain("<script>x</script>");
    expect(evil).toContain('href="/homes?q=%22%3E%3Cscript%3Ex%3C%2Fscript%3E"');
  });

  it("counts a tap on the office phone with the site's own three words", async () => {
    const script = (pathname: string) =>
      /<script>(document\.querySelector.*?)<\/script>/.exec(
        busyPageHtml({ retryAfter: 45, pathname, search: "" }),
      )![1];
    const tap = async (pathname: string, stored: string | null) => {
      let click = () => {};
      const sendBeacon = vi.fn((url: string, body: Blob) => Boolean(url && body));
      new Function("document", "navigator", "sessionStorage", script(pathname))(
        {
          querySelector: () => ({ addEventListener: (_: string, fn: () => void) => (click = fn) }),
        },
        { sendBeacon },
        { getItem: (key: string) => (key === "ar:referrer" ? stored : null) },
      );
      click();
      const [url, body] = sendBeacon.mock.calls[0];
      return [url, body.type, JSON.parse(await body.text())];
    };
    expect(html).toContain('data-cta-position="inline"');
    expect(await tap("/areas/buford/no-hoa", "ai")).toEqual([
      "/api/telemetry/tel-click",
      "application/json",
      { page_class: "facet_feature", cta_position: "inline", referrer_class: "ai" },
    ]);
    expect((await tap("/homes", null))[2]).toMatchObject({
      page_class: "search",
      referrer_class: "direct",
    });
    expect(script("/homes/</script>'x")).not.toContain("'x");
  });

  it("says how long to wait in plain words", () => {
    expect(waitPhrase(30)).toBe("in a minute");
    expect(waitPhrase(600)).toBe("in about 10 minutes");
    expect(waitPhrase(3 * 3600)).toBe("in about 3 hours");
    expect(waitPhrase(3600 + 1800)).toBe("in about 2 hours");
    expect(retryHref("/homes/a", "")).toBe("/homes/a");
    expect(retryHref("/homes", "?_rsc=1")).toBe("/homes");
  });
});
