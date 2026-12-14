import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listingSlugState } from "@/lib/listings/queries";
import { hitRateLimits } from "@/lib/rate-limit-db";
import { proxy } from "@/proxy";
import { vercelAliasRedirect } from "./vercel-alias-redirect";

// The proxy's database work, so a test can see that none happens.
vi.mock("@/lib/rate-limit-db", () => ({
  hitRateLimits: vi.fn(async () => ({ ok: true, retryAfter: 0, exceeded: null })),
}));
vi.mock("@/lib/listings/queries", () => ({
  listingSlugState: vi.fn(async () => "ok"),
  findSlugByHash: vi.fn(async () => null),
}));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

const ALIAS = "adams-realty-website.vercel.app";
const SLUG = "1504-magnolia-ct-canon-ga-30520-17c6dgn";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36";

/** A request for `path` with this Host header (null: none, so the URL's host). */
function req(host: string | null, path: string, method = "GET") {
  const headers: Record<string, string> = { "user-agent": CHROME };
  if (host !== null) headers.host = host;
  return new NextRequest(`https://${host ?? ALIAS}${path}`, { method, headers });
}

const target = (host: string | null, path: string, method?: string) =>
  vercelAliasRedirect(req(host, path, method))?.toString() ?? null;

describe("vercelAliasRedirect", () => {
  it("sends a page load on the production alias to the same path and query on adamsrealtyga.com", () => {
    expect(target(ALIAS, "/")).toBe("https://adamsrealtyga.com/");
    expect(target(ALIAS, "/homes?q=Royston%20GA&mode=buy&page=2")).toBe(
      "https://adamsrealtyga.com/homes?q=Royston%20GA&mode=buy&page=2",
    );
    expect(target(ALIAS, `/homes/${SLUG}`)).toBe(`https://adamsrealtyga.com/homes/${SLUG}`);
    expect(target(ALIAS, "/areas/royston/x%2Fy?a=%E2%9C%93&b=&c")).toBe(
      "https://adamsrealtyga.com/areas/royston/x%2Fy?a=%E2%9C%93&b=&c",
    );
    expect(target(ALIAS, "/apiary")).toBe("https://adamsrealtyga.com/apiary");
    expect(target(ALIAS, "/api-docs")).toBe("https://adamsrealtyga.com/api-docs");
  });

  it("matches the host in any case and with a port, and HEAD as well as GET", () => {
    expect(target("ADAMS-Realty-Website.Vercel.APP", "/about")).toBe(
      "https://adamsrealtyga.com/about",
    );
    expect(target(`${ALIAS}:443`, "/about")).toBe("https://adamsrealtyga.com/about");
    expect(target(ALIAS, "/about", "HEAD")).toBe("https://adamsrealtyga.com/about");
  });

  it("reads the URL's host only when there's no Host header, and never X-Forwarded-Host", () => {
    expect(target(null, "/about")).toBe("https://adamsrealtyga.com/about");
    const forwarded = new NextRequest("https://adamsrealtyga.com/about", {
      headers: { host: "adamsrealtyga.com", "x-forwarded-host": ALIAS },
    });
    expect(vercelAliasRedirect(forwarded)).toBeNull();
    // The Host header decides over the URL.
    const other = new NextRequest(`https://${ALIAS}/about`, {
      headers: { host: "adamsrealtyga.com" },
    });
    expect(vercelAliasRedirect(other)).toBeNull();
  });

  it("keeps a path that starts with // on adamsrealtyga.com", () => {
    expect(target(ALIAS, "//evil.example/x?y=1")).toBe(
      "https://adamsrealtyga.com//evil.example/x?y=1",
    );
  });

  it("leaves form posts and server actions alone", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(target(ALIAS, "/", method), method).toBeNull();
      expect(target(ALIAS, `/homes/${SLUG}`, method), method).toBeNull();
    }
  });

  it("leaves the API alone (Vercel Cron, auth)", () => {
    for (const path of [
      "/api",
      "/api/cron/sync",
      "/api/cron/sync?purge=1",
      "/api/cron/alerts",
      "/api/auth/get-session",
      "/api/auth/reset-password/abc?callbackURL=%2Freset-password",
    ]) {
      expect(target(ALIAS, path), path).toBeNull();
    }
  });

  it("leaves every other host alone: preview deployments, the site itself, lookalikes", () => {
    for (const host of [
      "adams-realty-website-git-seo-d3-vercel-host-301-adams-realty.vercel.app",
      "adams-realty-website-abc123xyz-adams-realty.vercel.app",
      "adamsrealtyga.com",
      "www.adamsrealtyga.com",
      "localhost",
      "localhost:3000",
      `${ALIAS}.evil.com`,
      `x${ALIAS}`,
      "adams-realty-website.vercel.app.",
      "vercel.app",
    ]) {
      expect(target(host, "/"), host).toBeNull();
      expect(target(host, `/homes/${SLUG}?q=1`), host).toBeNull();
    }
  });
});

describe("the proxy on the production alias", () => {
  it("answers the 301 first: before the preview gate, the rate limit and the listing checks", async () => {
    vi.stubEnv("PREVIEW_PASSWORD", "dogwood-spring");
    for (const method of ["GET", "HEAD"]) {
      const res = await proxy(req(ALIAS, `/homes/${SLUG}?utm_source=x`, method));
      expect(res.status, method).toBe(301);
      expect(res.headers.get("location"), method).toBe(
        `https://adamsrealtyga.com/homes/${SLUG}?utm_source=x`,
      );
      expect(res.headers.get("x-middleware-next"), method).toBeNull();
    }
    expect(hitRateLimits).not.toHaveBeenCalled();
    expect(listingSlugState).not.toHaveBeenCalled();
  });

  it("works as before for the API, form posts and every other host", async () => {
    const cron = await proxy(req(ALIAS, "/api/cron/sync"));
    expect(cron.headers.get("x-middleware-next")).toBe("1");
    expect(cron.headers.get("location")).toBeNull();

    const post = await proxy(req(ALIAS, "/", "POST"));
    expect(post.headers.get("x-middleware-next")).toBe("1");

    for (const host of [
      "adamsrealtyga.com",
      "adams-realty-website-abc123xyz-adams-realty.vercel.app",
    ]) {
      const res = await proxy(req(host, "/"));
      expect(res.headers.get("x-middleware-next"), host).toBe("1");
      expect(res.headers.get("location"), host).toBeNull();
    }

    vi.stubEnv("PREVIEW_PASSWORD", "dogwood-spring");
    const gated = await proxy(req("adamsrealtyga.com", "/"));
    expect(gated.status).toBe(307);
    expect(gated.headers.get("location")).toBe("https://adamsrealtyga.com/preview");
  });
});
