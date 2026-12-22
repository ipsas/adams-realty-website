"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TURNSTILE_FIELD } from "@/lib/turnstile";

/*
 * Cloudflare Turnstile on the lead forms, browser half (the server half and the rules are in
 * src/lib/turnstile.ts). Invisible: no puzzle, no checkbox, nothing on screen, and the form
 * never waits on it for more than a moment. A form takes `[turnstileRef, stampTurnstile]` from
 * `useTurnstile()`, renders <TurnstileSlot ref={turnstileRef} /> beside its <Honeypot />, and
 * passes its FormData through `stampTurnstile` inside its action (so the button already says
 * "Sending…" and can't send twice), which adds the token.
 *
 * Without NEXT_PUBLIC_TURNSTILE_SITE_KEY (inlined when the site is built, and only when
 * TURNSTILE_SECRET_KEY is set too: next.config.ts) this is nothing at all: no script, no
 * element, no request, no log line.
 */

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** At most this long, a send waits for a token still on its way, then goes without one. */
const TOKEN_WAIT_MS = 3_000;
/**
 * Cloudflare accepts a token for 300 seconds. The widget renews an expired one by itself, but
 * a tab in the background runs its timers late, so a send never uses one older than this.
 */
const TOKEN_MAX_AGE_MS = 270_000;
/** The check starts once the form is about this close to the screen, or is touched. */
const NEAR_SCREEN = "300px";

type TurnstileApi = {
  render(container: HTMLElement, params: Record<string, unknown>): string | null | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let script: Promise<TurnstileApi | null> | null = null;

/** Cloudflare's script, added once per page; null when it can't load (blocked, offline). */
function loadTurnstile(): Promise<TurnstileApi | null> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  script ??= new Promise((resolve) => {
    const tag = document.createElement("script");
    tag.src = SCRIPT_URL;
    tag.async = true;
    tag.onload = () => resolve(window.turnstile ?? null);
    tag.onerror = () => {
      // Another form may try again later.
      script = null;
      tag.remove();
      resolve(null);
    };
    document.head.append(tag);
  });
  return script;
}

/** One form's widget: its current token, and the sends waiting for one. Exported for tests. */
export class TurnstileWidget {
  /** Can't run here (script blocked, widget error): sends don't wait. */
  failed = false;
  /** Set while the form is on the page. */
  start: () => void = () => {};
  /** Asks Cloudflare for the next token (each is accepted once). */
  next: () => void = () => {};
  private token: string | null = null;
  private tokenAt = 0;
  private waiting: ((token: string | null) => void)[] = [];

  /** A token from Cloudflare, or none when it expired. The first send waiting takes it. */
  settle(token: string | null) {
    this.token = null;
    if (!token) return;
    this.failed = false;
    const waiter = this.waiting.shift();
    if (waiter) return waiter(token);
    this.token = token;
    this.tokenAt = Date.now();
  }

  fail() {
    this.token = null;
    this.failed = true;
    this.release();
  }

  /** Lets every waiting send go without a token. */
  release() {
    for (const done of this.waiting.splice(0)) done(null);
  }

  /** The form left the page. */
  detach() {
    this.start = () => {};
    this.next = () => {};
    this.token = null;
    this.failed = false;
    this.release();
  }

  /**
   * The token in hand, for one send only. One older than `maxAgeMs` is dropped, and a fresh
   * one asked for.
   */
  take(maxAgeMs: number = TOKEN_MAX_AGE_MS): string | null {
    const token = this.token;
    this.token = null;
    if (token && Date.now() - this.tokenAt <= maxAgeMs) return token;
    if (token) this.next();
    return null;
  }

  wait(ms: number): Promise<string | null> {
    return new Promise((resolve) => {
      const done = (token: string | null) => {
        clearTimeout(timer);
        this.waiting = this.waiting.filter((other) => other !== done);
        resolve(token);
      };
      const timer = setTimeout(() => done(null), ms);
      this.waiting.push(done);
    });
  }
}

/**
 * Adds a token to `form`: the one in hand, or one still on its way, waiting up to `waitMs`
 * (never when the widget can't run), then asks for the next, since Cloudflare accepts each
 * once. Without one the form goes anyway. Exported for tests.
 */
export async function stampToken(
  widget: TurnstileWidget,
  form: FormData,
  waitMs: number = TOKEN_WAIT_MS,
): Promise<FormData> {
  widget.start();
  const token = widget.take() ?? (widget.failed ? null : await widget.wait(waitMs));
  if (token) {
    form.set(TURNSTILE_FIELD, token);
    widget.next();
  }
  return form;
}

/**
 * The ref for <TurnstileSlot />, and `stamp(formData)`, which adds the token to the form's data
 * (see `stampToken`).
 */
export function useTurnstile(): readonly [
  ref: (el: HTMLDivElement | null) => void,
  stamp: (form: FormData) => Promise<FormData>,
] {
  const [el, slot] = useState<HTMLDivElement | null>(null);
  const ref = useRef<TurnstileWidget | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !el) return;
    const widget = (ref.current ??= new TurnstileWidget());
    const form = el.closest("form") ?? el.parentElement ?? el;
    let cancelled = false;
    let started = false;
    let api: TurnstileApi | null = null;
    let id: string | null = null;

    const start = () => {
      if (started) return;
      started = true;
      unwatch();
      void loadTurnstile().then((loaded) => {
        if (cancelled) return;
        if (!loaded) return widget.fail();
        try {
          id =
            loaded.render(el, {
              sitekey: SITE_KEY,
              // Shown only if Cloudflare needed a click, which an Invisible widget never does;
              // the slot is zero-sized anyway, so nothing can appear or move.
              appearance: "interaction-only",
              execution: "render",
              "response-field": false,
              "refresh-expired": "auto",
              tabindex: -1,
              callback: (token: string) => widget.settle(token),
              "expired-callback": () => widget.settle(null),
              "timeout-callback": () => widget.settle(null),
              "error-callback": () => {
                widget.fail();
                // Handled: the form sends without a token and the server flags the lead.
                return true;
              },
            }) ?? null;
          api = loaded;
        } catch {
          widget.fail();
        }
      });
    };
    const near =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) start();
            },
            { rootMargin: NEAR_SCREEN },
          );
    function unwatch() {
      near?.disconnect();
      form.removeEventListener("focusin", start);
      form.removeEventListener("pointerdown", start);
    }

    widget.start = start;
    widget.next = () => {
      if (!api || !id) return;
      try {
        api.reset(id);
      } catch {
        widget.fail();
      }
    };
    form.addEventListener("focusin", start);
    form.addEventListener("pointerdown", start);
    if (near) near.observe(form);
    else start();

    return () => {
      cancelled = true;
      unwatch();
      widget.detach();
      if (api && id) {
        try {
          api.remove(id);
        } catch {
          // Already gone with the page.
        }
      }
    };
  }, [el]);

  const stamp = useCallback(async (form: FormData) => {
    const widget = ref.current;
    return SITE_KEY && widget ? stampToken(widget, form) : form;
  }, []);

  return [slot, stamp] as const;
}

/**
 * Where the widget lives: zero-sized and out of the layout, hidden from screen readers (its
 * frame is out of the tab order too). Nothing at all without a site key.
 */
export function TurnstileSlot({ ref }: { ref: (el: HTMLDivElement | null) => void }) {
  if (!SITE_KEY) return null;
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute h-0 w-0 overflow-hidden" />
  );
}
