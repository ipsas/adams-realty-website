import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TURNSTILE_FIELD } from "@/lib/turnstile";

// The lead forms' invisible Turnstile, browser half: nothing at all without a site key, and
// with one, a send never waits on Cloudflare for more than a moment.

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.useRealTimers();
});

/** The module as a build with (or without) a site key would have it. */
async function load(siteKey?: string) {
  vi.resetModules();
  if (siteKey !== undefined) vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", siteKey);
  return import("./turnstile");
}

/** Server-renders a form using the hook, and hands back its `stamp`. */
async function renderForm(mod: Awaited<ReturnType<typeof load>>) {
  let stamp: ((form: FormData) => Promise<FormData>) | undefined;
  function Form() {
    const [ref, stampTurnstile] = mod.useTurnstile();
    stamp = stampTurnstile;
    return createElement("form", null, createElement(mod.TurnstileSlot, { ref }));
  }
  return { html: renderToStaticMarkup(createElement(Form)), stamp: stamp! };
}

describe("without a site key", () => {
  it("renders nothing and adds nothing to the form", async () => {
    expect(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    const { html, stamp } = await renderForm(await load());
    expect(html).toBe("<form></form>");
    const data = new FormData();
    data.set("name", "Jordan");
    expect(await stamp(data)).toBe(data);
    expect([...data.keys()]).toEqual(["name"]);
  });

  it("treats a blank key as none", async () => {
    const { html } = await renderForm(await load("  "));
    expect(html).toBe("<form></form>");
  });
});

describe("with a site key", () => {
  it("renders one zero-sized slot out of the layout, hidden from screen readers", async () => {
    const { html } = await renderForm(await load("0x4AAAAAAA-test-site-key"));
    expect(html).toBe(
      '<form><div aria-hidden="true" class="pointer-events-none absolute h-0 w-0 overflow-hidden"></div></form>',
    );
    // The key itself is for Cloudflare's script, not the page's markup.
    expect(html).not.toContain("0x4AAAAAAA");
  });
});

describe("stampToken", () => {
  const widget = async () => {
    const { TurnstileWidget, stampToken } = await load("0x4AAAAAAA-test-site-key");
    const w = new TurnstileWidget();
    w.start = vi.fn();
    w.next = vi.fn();
    return { w, stampToken };
  };

  it("adds a token in hand, then asks for the next (each is accepted once)", async () => {
    const { w, stampToken } = await widget();
    w.settle("tok-1");
    const data = await stampToken(w, new FormData());
    expect(data.get(TURNSTILE_FIELD)).toBe("tok-1");
    expect(w.next).toHaveBeenCalledOnce();
  });

  it("waits a moment for a token on its way", async () => {
    const { w, stampToken } = await widget();
    const sending = stampToken(w, new FormData(), 1_500);
    expect(w.start).toHaveBeenCalledOnce();
    setTimeout(() => w.settle("tok-2"), 10);
    expect((await sending).get(TURNSTILE_FIELD)).toBe("tok-2");
  });

  it("sends without one after the wait, rather than hold the person up", async () => {
    vi.useFakeTimers();
    const { w, stampToken } = await widget();
    let sent: FormData | undefined;
    void stampToken(w, new FormData(), 1_500).then((d) => (sent = d));
    await vi.advanceTimersByTimeAsync(1_400);
    expect(sent).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(sent?.has(TURNSTILE_FIELD)).toBe(false);
    expect(w.next).not.toHaveBeenCalled();
  });

  it("doesn't wait at all when the check can't run here (script blocked, widget error)", async () => {
    const { w, stampToken } = await widget();
    w.fail();
    const started = Date.now();
    const data = await stampToken(w, new FormData(), 5_000);
    expect(Date.now() - started).toBeLessThan(500);
    expect(data.has(TURNSTILE_FIELD)).toBe(false);
  });

  it("lets a waiting send go when the form leaves the page", async () => {
    const { w, stampToken } = await widget();
    const sending = stampToken(w, new FormData(), 60_000);
    w.detach();
    expect((await sending).has(TURNSTILE_FIELD)).toBe(false);
  });

  it("hands each token to one send only", async () => {
    const { w, stampToken } = await widget();
    const first = stampToken(w, new FormData(), 1_500);
    const second = stampToken(w, new FormData(), 1_500);
    w.settle("tok-a");
    expect((await first).get(TURNSTILE_FIELD)).toBe("tok-a");
    w.settle("tok-b");
    expect((await second).get(TURNSTILE_FIELD)).toBe("tok-b");
    // And one in hand goes once.
    w.settle("tok-c");
    expect((await stampToken(w, new FormData(), 0)).get(TURNSTILE_FIELD)).toBe("tok-c");
    expect((await stampToken(w, new FormData(), 0)).has(TURNSTILE_FIELD)).toBe(false);
  });

  it("never sends a token near Cloudflare's 5-minute limit: it asks for a fresh one", async () => {
    vi.useFakeTimers();
    const { w, stampToken } = await widget();
    w.settle("tok-old");
    // A tab left in the background, whose timers ran late.
    await vi.advanceTimersByTimeAsync(280_000);
    const sending = stampToken(w, new FormData(), 3_000);
    expect(w.next).toHaveBeenCalledOnce();
    w.settle("tok-fresh");
    expect((await sending).get(TURNSTILE_FIELD)).toBe("tok-fresh");
  });

  it("an expired token isn't sent; the refreshed one is", async () => {
    const { w, stampToken } = await widget();
    w.settle("old");
    w.settle(null);
    const sending = stampToken(w, new FormData(), 1_500);
    w.settle("fresh");
    expect((await sending).get(TURNSTILE_FIELD)).toBe("fresh");
  });
});
