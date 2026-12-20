"use client";

import { useEffect } from "react";
import { browserSessionStorage, readJSON, SESSION_KEYS, writeJSON } from "@/lib/local-store";
import { tapOf, TEL_CLICK_PATH, type TelClick, visitReferrer } from "@/lib/telemetry/tel-click";

declare global {
  interface Window {
    /** GA4's tag, when the site has one. */
    gtag?: (command: "event", name: string, params: Record<string, string>) => void;
  }
}

/** To GA4 if the site has it, else to our own route. The dialer opens either way. */
export function sendTap(tap: TelClick) {
  if (typeof window.gtag === "function") {
    window.gtag("event", "tel_click", tap);
    return;
  }
  const body = JSON.stringify(tap);
  const beacon = navigator.sendBeacon?.(
    TEL_CLICK_PATH,
    new Blob([body], { type: "application/json" }),
  );
  if (beacon) return;
  void fetch(TEL_CLICK_PATH, {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}

/**
 * Counts taps on the site's phone numbers (src/lib/telemetry/tel-click.ts), from one listener
 * for every `tel:` link, those in the map's popups included. A link's `data-cta-position`
 * says where it is. Never stops or delays the call.
 */
export function TelClickTracker() {
  useEffect(() => {
    const storage = browserSessionStorage();
    const referrer = visitReferrer(
      document.referrer,
      window.location.origin,
      readJSON<string | null>(SESSION_KEYS.referrer, null, storage),
    );
    writeJSON(SESSION_KEYS.referrer, referrer, storage);

    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href^='tel:']");
      if (!link) return;
      const { href, dataset } = link;
      try {
        const tap = tapOf(
          { href, position: dataset.ctaPosition },
          window.location.pathname,
          referrer,
        );
        if (tap) sendTap(tap);
      } catch {
        // A count is never worth a broken call link.
      }
    };
    // Capture: a map popup stops its clicks from bubbling.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
