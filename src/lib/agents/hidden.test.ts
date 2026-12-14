import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hiddenAgents, type HiddenAgent } from "@/config/hidden-agents";
import { hitRateLimits } from "@/lib/rate-limit-db";
import { proxy } from "@/proxy";
import {
  agentNotHiddenSql,
  hiddenAgentRedirect,
  hiddenAgentSql,
  isHiddenAgent,
  listingAgentHiddenSql,
  normalizeName,
} from "./hidden";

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

const render = (fragment: Parameters<PgDialect["sqlToQuery"]>[0]) =>
  new PgDialect().sqlToQuery(fragment);

describe("the hidden agents config", () => {
  it("hides Erika Lane (formerly Erika Norris) by slug, MLS agent ID and both names", () => {
    expect(hiddenAgents).toEqual([
      {
        slug: "erika-lane",
        names: ["Erika Lane", "Erika Norris"],
        mlsAgentIds: ["NORRISERIKA"],
        photoPaths: ["/team/erika-lane.webp"],
      },
    ]);
  });
});

describe("normalizeName", () => {
  it("lowercases and makes each run of punctuation and spaces one space", () => {
    expect(normalizeName("  Lane,  Erika M. ")).toBe("lane erika m");
    expect(normalizeName("ERIKA-LANE")).toBe("erika lane");
    expect(normalizeName("")).toBe("");
  });
});

describe("isHiddenAgent", () => {
  it("matches the slug in any case", () => {
    expect(isHiddenAgent({ slug: "erika-lane" })).toBe(true);
    expect(isHiddenAgent({ slug: "Erika-Lane" })).toBe(true);
    expect(isHiddenAgent({ slug: " ERIKA-LANE " })).toBe(true);
  });

  it("matches the MLS agent ID in any case, trimmed", () => {
    expect(isHiddenAgent({ mlsAgentId: "NORRISERIKA" })).toBe(true);
    expect(isHiddenAgent({ mlsAgentId: " norriserika " })).toBe(true);
  });

  it("matches her names however the feed writes them", () => {
    for (const name of [
      "Erika Lane",
      "ERIKA LANE",
      "erika lane",
      "Lane, Erika",
      "Erika M. Lane",
      "Erika  Lane ",
      "Erika Norris",
      "NORRIS, ERIKA",
      "Erika J Norris",
    ]) {
      expect(isHiddenAgent({ name }), name).toBe(true);
    }
  });

  it("matches an agents row on any one of slug, MLS agent ID or name", () => {
    const row = { slug: "someone-else", name: "Someone Else", mlsAgentId: "GA-777" };
    expect(isHiddenAgent(row)).toBe(false);
    expect(isHiddenAgent({ ...row, slug: "erika-lane" })).toBe(true);
    expect(isHiddenAgent({ ...row, mlsAgentId: "NORRISERIKA" })).toBe(true);
    // Her live row with a corrected MLS agent ID is still hidden by slug and name.
    expect(isHiddenAgent({ slug: "erika-lane", name: "Erika Lane", mlsAgentId: "LANEE" })).toBe(
      true,
    );
  });

  it("matches no one else", () => {
    for (const name of [
      "Erika Smith",
      "Jane Lane",
      "Anitra Thompson",
      "Andrea Anderegg",
      "Emily Cooper",
      "Avery McGarity",
      "Erikalane",
      "Erik Lane",
      "Erika Lanes",
      "Lane Norris",
      "",
    ]) {
      expect(isHiddenAgent({ name }), name).toBe(false);
    }
    for (const slug of ["andrea-anderegg", "emily-cooper", "erika", "erika-lane-2", ""]) {
      expect(isHiddenAgent({ slug }), slug).toBe(false);
    }
    for (const mlsAgentId of ["ANDEREGGAA", "EC7733", "AM6239", "THOMPSONANIT", "NORRIS", ""]) {
      expect(isHiddenAgent({ mlsAgentId }), mlsAgentId).toBe(false);
    }
    expect(isHiddenAgent({})).toBe(false);
    expect(isHiddenAgent({ slug: null, name: null, mlsAgentId: null })).toBe(false);
  });

  it("hides no one when the config is empty: deleting the entry restores her", () => {
    expect(
      isHiddenAgent({ slug: "erika-lane", name: "Erika Lane", mlsAgentId: "NORRISERIKA" }, []),
    ).toBe(false);
  });
});

describe("the SQL conditions", () => {
  it("test the agents row's slug, MLS agent ID and name, qualified with its table", () => {
    const { sql, params } = render(hiddenAgentSql("ha"));
    expect(sql).toContain('lower("ha"."slug") in ($1)');
    expect(sql).toContain('upper(trim("ha"."mls_agent_id")) in ($2)');
    expect(sql).toContain(
      `regexp_replace(lower(coalesce("ha"."name", '')), '[^a-z0-9]+', ' ', 'g')`,
    );
    expect(sql).toMatch(/^coalesce\(/);
    expect(params).toEqual([
      "erika-lane",
      "NORRISERIKA",
      "(^| )erika( |$)",
      "(^| )lane( |$)",
      "(^| )erika( |$)",
      "(^| )norris( |$)",
    ]);
  });

  it("filter the public agent reads on the agents table by default", () => {
    const { sql } = render(agentNotHiddenSql());
    expect(sql).toMatch(/^not coalesce\(/);
    expect(sql).toContain('lower("agents"."slug")');
  });

  it("test a listing's agents row and its own list_agent_name", () => {
    const { sql } = render(listingAgentHiddenSql());
    expect(sql).toContain('ha.id = "listings"."list_agent_id"');
    expect(sql).toContain(`lower(coalesce("listings"."list_agent_name", ''))`);
  });

  it("are false with an empty config", () => {
    expect(render(hiddenAgentSql("agents", [])).sql).toBe("coalesce((false), false)");
    const { sql, params } = render(listingAgentHiddenSql([]));
    expect(sql).toContain("and coalesce((false), false)");
    expect(sql).toMatch(/or false\)$/);
    expect(params).toEqual([]);
  });

  it("use the word patterns isHiddenAgent's name rule does", () => {
    // The SQL's name rule, run in JS: each pair of patterns against the normalized name.
    const { params } = render(listingAgentHiddenSql());
    const patterns = (params as string[]).filter((p) => p.startsWith("(^| )"));
    const pairs = [0, 2].map((i) => [new RegExp(patterns[i]), new RegExp(patterns[i + 1])]);
    const sqlRule = (name: string) =>
      pairs.some(([a, b]) => a.test(normalizeName(name)) && b.test(normalizeName(name)));
    for (const name of [
      "Lane, Erika",
      "ERIKA M. LANE",
      "Erika Norris",
      "Erika Smith",
      "Jane Lane",
      "Erikalane",
      "Anitra Thompson",
    ]) {
      expect(sqlRule(name), name).toBe(isHiddenAgent({ name }));
    }
  });

  it("need no escaping: configured names normalize to a-z, 0-9 and spaces", () => {
    const odd: HiddenAgent[] = [
      { slug: "x", names: ["Ann-Marie O'Neil (Jr.)"], mlsAgentIds: [], photoPaths: [] },
    ];
    expect(render(hiddenAgentSql("agents", odd)).params).toEqual([
      "x",
      "(^| )ann( |$)",
      "(^| )jr( |$)",
    ]);
  });
});

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36";
const req = (path: string, method = "GET") =>
  new NextRequest(`https://adamsrealtyga.com${path}`, {
    method,
    headers: { host: "adamsrealtyga.com", "user-agent": CHROME },
  });
const target = (path: string, method?: string) =>
  hiddenAgentRedirect(req(path, method))?.toString() ?? null;

describe("hiddenAgentRedirect", () => {
  it("sends her profile to /agents, in any case, with a trailing slash, without the query", () => {
    for (const path of [
      "/agents/erika-lane",
      "/agents/erika-lane/",
      "/agents/Erika-Lane",
      "/AGENTS/ERIKA-LANE",
      "/agents/erika-lane?utm_source=x&ref=y",
      "/agents/erika%2Dlane",
      "/agents/erika-lane?_rsc=abc",
    ]) {
      expect(target(path), path).toBe("https://adamsrealtyga.com/agents");
    }
    expect(target("/agents/erika-lane", "HEAD")).toBe("https://adamsrealtyga.com/agents");
  });

  it("leaves every other path, and form posts, alone", () => {
    for (const path of [
      "/agents",
      "/agents/",
      "/agents/andrea-anderegg",
      "/agents/erika-lane-2",
      "/agents/erika",
      "/agents/erika-lane/opengraph-image",
      "/agents/erika-lane//",
      "/team/erika-lane.webp",
      "/homes/erika-lane",
      "/agents/%E0%A4%A",
    ]) {
      expect(target(path), path).toBeNull();
    }
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(target("/agents/erika-lane", method), method).toBeNull();
    }
  });

  it("redirects no one when the config is empty", () => {
    expect(hiddenAgentRedirect(req("/agents/erika-lane"), [])).toBeNull();
  });
});

describe("the proxy on her profile", () => {
  it("answers a permanent 301 to /agents, with no database work", async () => {
    for (const method of ["GET", "HEAD"]) {
      const res = await proxy(req("/agents/erika-lane?utm_source=x", method));
      expect(res.status, method).toBe(301);
      expect(res.headers.get("location"), method).toBe("https://adamsrealtyga.com/agents");
      expect(res.headers.get("x-middleware-next"), method).toBeNull();
    }
    expect(hitRateLimits).not.toHaveBeenCalled();
  });

  it("stays behind the preview gate", async () => {
    vi.stubEnv("PREVIEW_PASSWORD", "dogwood-spring");
    const gated = await proxy(req("/agents/erika-lane"));
    expect(gated.status).toBe(307);
    expect(gated.headers.get("location")).toMatch(/^https:\/\/adamsrealtyga\.com\/preview(\?|$)/);
  });

  it("lets every other agent's profile through", async () => {
    const res = await proxy(req("/agents/andrea-anderegg"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("location")).toBeNull();
  });
});
