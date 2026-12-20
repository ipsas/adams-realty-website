import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const TAP = { page_class: "listing", cta_position: "sticky_bar", referrer_class: "google" };

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://adamsrealtyga.com/api/telemetry/tel-click", {
      method: "POST",
      body,
      headers: { "content-type": "application/json", ...headers },
    }),
  );

const log = vi.spyOn(console, "info");
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterAll(() => log.mockRestore());

describe("POST /api/telemetry/tel-click", () => {
  it("answers 204 with no body, and logs one line of the three words", async () => {
    const res = await post(JSON.stringify(TAP), { "sec-fetch-site": "same-origin" });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({ event: "tel_click", ...TAP });
  });

  it("logs nothing of the request around it", async () => {
    await post(JSON.stringify(TAP), {
      "x-forwarded-for": "203.0.113.9",
      "user-agent": "Mozilla/5.0 (iPhone)",
      cookie: "session=secret",
      referer: "https://adamsrealtyga.com/homes/1-oak-st",
    });
    expect(String(log.mock.calls[0][0])).not.toMatch(/203\.0\.113|iPhone|secret|oak-st/);
  });

  it.each([
    ["an unknown page class", { ...TAP, page_class: "checkout" }],
    ["an unknown position", { ...TAP, cta_position: "<script>" }],
    ["an unknown referrer class", { ...TAP, referrer_class: "facebook" }],
    ["a missing field", { page_class: "home", cta_position: "hero" }],
    ["an extra field, such as a phone number", { ...TAP, phone: "706-246-0053" }],
    ["a list", [TAP]],
    ["null", null],
  ])("refuses %s, and logs nothing", async (_name, body) => {
    expect((await post(JSON.stringify(body))).status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses text that isn't JSON, and an empty body", async () => {
    expect((await post("page_class=home")).status).toBe(400);
    expect((await post("")).status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses a body far longer than a valid one", async () => {
    expect((await post(JSON.stringify({ ...TAP, pad: "x".repeat(600) }))).status).toBe(413);
    expect((await post("{}", { "content-length": "100000" })).status).toBe(413);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses another site's page", async () => {
    for (const from of ["cross-site", "same-site", "none"]) {
      expect((await post(JSON.stringify(TAP), { "sec-fetch-site": from })).status).toBe(403);
    }
    expect(log).not.toHaveBeenCalled();
  });
});
