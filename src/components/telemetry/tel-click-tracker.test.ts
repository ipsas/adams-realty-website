import { afterEach, describe, expect, it, vi } from "vitest";
import type { TelClick } from "@/lib/telemetry/tel-click";
import { sendTap } from "./tel-click-tracker";

const TAP: TelClick = { page_class: "facet_feature", cta_position: "hero", referrer_class: "ai" };
const PATH = "/api/telemetry/tel-click";

/** The browser's globals, each a spy. */
function browser({ gtag = false, beacon = true as boolean | null } = {}) {
  const spies = {
    gtag: vi.fn(),
    sendBeacon: vi.fn((url: string, body: Blob) => Boolean(beacon && url && body)),
    fetch: vi.fn(async () => new Response(null, { status: 204 })),
  };
  vi.stubGlobal("window", gtag ? { gtag: spies.gtag } : {});
  vi.stubGlobal("navigator", beacon === null ? {} : { sendBeacon: spies.sendBeacon });
  vi.stubGlobal("fetch", spies.fetch);
  return spies;
}

afterEach(() => vi.unstubAllGlobals());

describe("sendTap", () => {
  it("sends a GA4 event, and no beacon, when the site has gtag", () => {
    const { gtag, sendBeacon, fetch } = browser({ gtag: true });
    sendTap(TAP);
    expect(gtag).toHaveBeenCalledExactlyOnceWith("event", "tel_click", TAP);
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("otherwise beacons the same fields to our own route as JSON", async () => {
    const { sendBeacon, fetch } = browser();
    sendTap(TAP);
    expect(sendBeacon).toHaveBeenCalledOnce();
    const [url, body] = sendBeacon.mock.calls[0];
    expect(url).toBe(PATH);
    expect(body.type).toBe("application/json");
    expect(JSON.parse(await body.text())).toEqual(TAP);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["refuses", false],
    ["has no", null],
  ])("falls back to a keepalive fetch when the browser %s beacon", (_name, beacon) => {
    const { fetch } = browser({ beacon });
    sendTap(TAP);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      PATH,
      expect.objectContaining({ method: "POST", keepalive: true, body: JSON.stringify(TAP) }),
    );
  });
});
