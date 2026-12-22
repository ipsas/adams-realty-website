import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Executor } from "@/db";
import { TURNSTILE_FIELD, type TurnstileConfig } from "@/lib/turnstile";
import { submitInquiry, type SubmitContext } from "./submit";

/**
 * The Turnstile check and the sales-pitch filter in submitInquiry, with the database and the
 * mailer stood in for: whether a lead is stored as new (and emailed) or as suspected spam (and
 * not), and that the sender is thanked either way. submit.db.test.ts covers the rest against
 * Postgres.
 */

const h = vi.hoisted(() => ({ known: false, emailed: [] as unknown[] }));
vi.mock("@/lib/form-guard", () => ({
  hitFormLimits: async () => ({ ok: true, retryAfter: 0, exceeded: null }),
  countLeadToken: async () => true,
  isKnownCustomer: async () => h.known,
  retryPhrase: () => "a minute",
}));
// A timer token from a form that was open half a minute: no timing signal.
vi.mock("@/lib/form-token", () => ({
  formTokenSecret: () => "secret",
  readFormToken: () => ({ id: "token-1", elapsedMs: 30_000 }),
}));
vi.mock("./notify", () => ({
  leadEmailInput: (input: unknown) => input,
  sendNewLeadEmails: async (_deps: unknown, lead: unknown) => void h.emailed.push(lead),
}));

/** A query chain that resolves to `rows` however it's built. */
function chain(rows: unknown[]) {
  const q: Record<string, unknown> = {};
  for (const m of ["from", "where", "limit", "values", "returning"]) q[m] = () => q;
  q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(rows).then(resolve, reject);
  return q;
}

let inserted: Record<string, unknown>[];
const db = {
  select: () => chain([]),
  insert: () => ({
    values: (v: Record<string, unknown>) => {
      inserted.push(v);
      return chain([{ id: "lead-1" }]);
    },
  }),
} as unknown as Executor;

const ctx: SubmitContext = {
  ip: "203.0.113.7",
  userId: null,
  referer: "https://adams.example/contact",
  userAgent: "Mozilla/5.0",
};

const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const form = (over: Record<string, string> = {}) => ({
  type: "question",
  source: "contact",
  name: "Jordan Buyer",
  email: "jordan@example.com",
  message: "Do you have anything near the lake under $300k?",
  website: "",
  formToken: "stubbed",
  [TURNSTILE_FIELD]: TOKEN,
  ...over,
});

/** A siteverify stand-in. */
function cloudflare(answer: () => Promise<Response>) {
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push(new URLSearchParams(init?.body as URLSearchParams));
    const signal = init?.signal;
    return Promise.race([
      answer(),
      new Promise<Response>((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
    ]);
  });
  const calls: URLSearchParams[] = [];
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}
const json = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });

const submit = (raw: Record<string, string>, turnstile?: TurnstileConfig | null) =>
  submitInquiry(raw, ctx, {
    db,
    send: async () => ({ ok: true as const }),
    siteUrl: "https://adams.example",
    inbox: "office@adams.example",
    production: true,
    turnstile,
  });

const stored = () => {
  expect(inserted).toHaveLength(1);
  return inserted[0] as {
    status: string;
    agentId: unknown;
    message: string | null;
    metadata: Record<string, string>;
  };
};

beforeEach(() => {
  inserted = [];
  h.emailed = [];
  h.known = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("submitInquiry with Turnstile", () => {
  it("off (no keys): no check at all; a lead is new and emailed", async () => {
    for (const turnstile of [undefined, null]) {
      inserted = [];
      h.emailed = [];
      // Even with no token: nobody asked the browser for one.
      const res = await submit(form({ [TURNSTILE_FIELD]: "" }), turnstile);
      expect(res).toMatchObject({ ok: true, spam: [] });
      expect(stored().status).toBe("new");
      expect(stored().metadata.spam).toBeUndefined();
      expect(h.emailed).toHaveLength(1);
    }
  });

  it("a good token: checked with Cloudflare (token and address), new and emailed", async () => {
    const cf = cloudflare(json({ success: true }));
    const res = await submit(form(), { secret: "s3cret", fetch: cf.fetch });
    expect(res).toMatchObject({ ok: true, spam: [] });
    expect(cf.calls).toHaveLength(1);
    expect(cf.calls[0].get("response")).toBe(TOKEN);
    expect(cf.calls[0].get("remoteip")).toBe("203.0.113.7");
    expect(stored().status).toBe("new");
    expect(h.emailed).toHaveLength(1);
  });

  it("no token: kept as spam (turnstile-missing), unassigned, not emailed, thanked as usual", async () => {
    const cf = cloudflare(json({ success: true }));
    const good = await submit(form(), { secret: "s3cret", fetch: cf.fetch });
    inserted = [];
    h.emailed = [];
    const res = await submit(form({ [TURNSTILE_FIELD]: "" }), { secret: "s3cret", fetch: cf.fetch });
    expect(res).toMatchObject({ ok: true, spam: ["turnstile-missing"] });
    expect(res.message).toBe(good.message);
    expect(cf.calls).toHaveLength(1);
    expect(stored()).toMatchObject({ status: "spam", agentId: null });
    expect(stored().metadata.spam).toBe("turnstile-missing");
    expect(h.emailed).toHaveLength(0);
  });

  it("a token Cloudflare refuses: kept as spam (turnstile-failed), not emailed", async () => {
    const cf = cloudflare(json({ success: false, "error-codes": ["invalid-input-response"] }));
    const res = await submit(form(), { secret: "s3cret", fetch: cf.fetch });
    expect(res).toMatchObject({ ok: true, spam: ["turnstile-failed"] });
    expect(stored().status).toBe("spam");
    expect(stored().metadata.spam).toBe("turnstile-failed");
    expect(h.emailed).toHaveLength(0);
  });

  it("Cloudflare not answering: kept as spam (turnstile-error) after the timeout, never a throw", async () => {
    const cf = cloudflare(() => new Promise<Response>(() => {}));
    const started = Date.now();
    const res = await submit(form(), { secret: "s3cret", fetch: cf.fetch, timeoutMs: 50 });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(res).toMatchObject({ ok: true, spam: ["turnstile-error"] });
    expect(stored().status).toBe("spam");
    expect(h.emailed).toHaveLength(0);
  });

  it("Cloudflare unreachable: the same, after asking once more", async () => {
    const cf = cloudflare(() => Promise.reject(new TypeError("fetch failed")));
    const res = await submit(form(), { secret: "s3cret", fetch: cf.fetch });
    expect(res).toMatchObject({ ok: true, spam: ["turnstile-error"] });
    expect(cf.calls).toHaveLength(2);
    expect(stored().status).toBe("spam");
  });

  it("spares someone the office has worked with a check that couldn't run, not a refused token", async () => {
    h.known = true;
    const cfg = (cf: ReturnType<typeof cloudflare>) => ({ secret: "s3cret", fetch: cf.fetch });
    // No token (a blocked script) or no answer (Cloudflare down): nothing says it's a robot.
    const missing = await submit(form({ [TURNSTILE_FIELD]: "" }), cfg(cloudflare(json({}))));
    expect(missing).toMatchObject({ ok: true, spam: [] });
    const down = cloudflare(() => Promise.reject(new TypeError("fetch failed")));
    expect((await submit(form(), cfg(down))).spam).toEqual([]);
    expect(inserted.map((row) => row.status)).toEqual(["new", "new"]);
    expect(h.emailed).toHaveLength(2);
    // Cloudflare saying no holds for everyone, like the honeypot and timer.
    const refused = cloudflare(json({ success: false, "error-codes": ["invalid-input-response"] }));
    expect((await submit(form(), cfg(refused))).spam).toEqual(["turnstile-failed"]);
  });

  it("strangers get no such pass", async () => {
    const res = await submit(form({ [TURNSTILE_FIELD]: "" }), { secret: "s3cret" });
    expect(res.spam).toEqual(["turnstile-missing"]);
  });

  it("invalid input is refused before anything is checked or stored", async () => {
    const cf = cloudflare(json({ success: true }));
    const res = await submit(form({ email: "nope" }), { secret: "s3cret", fetch: cf.fetch });
    expect(res.ok).toBe(false);
    expect(cf.calls).toHaveLength(0);
    expect(inserted).toHaveLength(0);
  });
});

describe("submitInquiry and sales pitches", () => {
  const PITCH =
    "Hi! Your website looks outdated. We're a web design agency and can build you a modern site for $499. Reply YES for a free mockup.";

  it("keeps a stranger's pitch as spam (pitch), unassigned and not emailed, and thanks them", async () => {
    const res = await submit(form({ message: PITCH }));
    expect(res).toMatchObject({ ok: true, spam: ["pitch"] });
    expect(res.message).toBeTruthy();
    expect(stored()).toMatchObject({ status: "spam", agentId: null });
    expect(stored().metadata.spam).toBe("pitch");
    expect(h.emailed).toHaveLength(0);
  });

  it("stores both reasons when a pitch is SEO and web design at once", async () => {
    const res = await submit(
      form({
        message:
          "Your website isn't showing up on Google. We're a digital agency: SEO and website redesign starting at $299. Reply YES.",
      }),
    );
    expect(res.spam).toEqual(["seo-pitch", "pitch"]);
    expect(stored().metadata.spam).toBe("seo-pitch,pitch");
  });

  it("lets the same words through from someone the office has worked with", async () => {
    h.known = true;
    const res = await submit(form({ message: PITCH }));
    expect(res).toMatchObject({ ok: true, spam: [] });
    expect(stored().status).toBe("new");
    expect(h.emailed).toHaveLength(1);
  });

  it("leaves a buyer who mentions web design alone", async () => {
    const res = await submit(
      form({
        message:
          "I'm a web developer relocating from Atlanta. I saw your listing on your website: is the farm on Hwy 17 still available?",
      }),
    );
    expect(res.spam).toEqual([]);
    expect(stored().status).toBe("new");
  });
});

describe("submitInquiry and pitches sent through the /sell valuation form", () => {
  const ADDRESS = "12 QA Test Ln, Gainesville, GA 30501";
  // What the form posts: the address is required, the timing select always has a value.
  const valuation = (notes: string) =>
    form({
      type: "valuation",
      source: "sell",
      address: ADDRESS,
      message: "Timing: just curious",
      notes,
    });
  const storedMessage = () => stored().message ?? "";

  it.each([
    "Hi, I'm a web designer and I'd like to offer my services to redesign your site. Let me know if you want to see samples.",
    "Hello, we noticed your website could use a redesign. Our agency builds websites for realtors. Interested in a quote?",
  ])("keeps a pitch in the notes as spam despite the address line: %s", async (notes) => {
    const real = await submit(valuation(""));
    inserted = [];
    h.emailed = [];
    const res = await submit(valuation(notes));
    expect(res).toMatchObject({ ok: true, spam: ["pitch"] });
    expect(res.message).toBe(real.message);
    expect(stored()).toMatchObject({ status: "spam", agentId: null });
    expect(stored().metadata.spam).toBe("pitch");
    expect(storedMessage()).toContain(notes);
    expect(storedMessage()).toContain(`Property address: ${ADDRESS}`);
    expect(h.emailed).toHaveLength(0);
  });

  it.each([
    "We're thinking of selling next spring and would like to know what our home is worth.",
    "",
  ])("stores a seller's request as new and emails it (notes: %j)", async (notes) => {
    const res = await submit(valuation(notes));
    expect(res).toMatchObject({ ok: true, spam: [] });
    expect(stored().status).toBe("new");
    expect(stored().metadata.spam).toBeUndefined();
    expect(storedMessage()).toContain(`Property address: ${ADDRESS}`);
    if (notes) expect(storedMessage()).toContain(notes);
    expect(h.emailed).toHaveLength(1);
  });
});
