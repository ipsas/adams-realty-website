import { describe, expect, it } from "vitest";
import { searchHref } from "@/lib/search/params";
import { placeHref, townGuideHref } from "./links";

describe("townGuideHref", () => {
  it("links a town with its own guide to that guide, by name or slug", () => {
    expect(townGuideHref("Gainesville")).toBe("/areas/gainesville");
    expect(townGuideHref("Flowery Branch")).toBe("/areas/flowery-branch");
    expect(townGuideHref("flowery-branch")).toBe("/areas/flowery-branch");
    expect(townGuideHref("BUFORD")).toBe("/areas/buford");
    expect(townGuideHref("Hall County")).toBe("/areas/hall-county");
  });

  it("is null for a town whose guide isn't indexed (src/config/corridor.ts)", () => {
    for (const town of ["Royston", "Franklin Springs", "Canon", "Lavonia", "Carnesville"]) {
      expect(townGuideHref(town), town).toBeNull();
    }
    for (const town of ["Commerce", "Jefferson", "Hartwell", "Toccoa"]) {
      expect(townGuideHref(town), town).toBeNull();
    }
  });

  it("links Hoschton, a section of the Braselton guide, to Braselton", () => {
    expect(townGuideHref("Hoschton")).toBe("/areas/braselton");
    expect(townGuideHref("hoschton")).toBe("/areas/braselton");
    expect(townGuideHref("Braselton")).toBe("/areas/braselton");
  });

  it("is null for a town without a guide", () => {
    expect(townGuideHref("Norcross")).toBeNull();
    expect(townGuideHref("Lawrenceville")).toBeNull();
  });

  it("is null for a lake, which isn't a town", () => {
    expect(townGuideHref("Lake Lanier")).toBeNull();
    expect(townGuideHref("Hartwell Lake")).toBeNull();
  });

  it("is null for nothing", () => {
    expect(townGuideHref("")).toBeNull();
    expect(townGuideHref(undefined)).toBeNull();
    expect(townGuideHref(null)).toBeNull();
  });
});

describe("placeHref", () => {
  it("links Braselton to its guide from any of its counties", () => {
    expect(placeHref("Braselton", "Jackson")).toBe("/areas/braselton");
    expect(placeHref("Braselton", "Barrow County")).toBe("/areas/braselton");
  });

  it("links a guide town in its own county to the guide", () => {
    expect(placeHref("Oakwood", "Hall")).toBe("/areas/oakwood");
  });

  it("searches for a town whose guide isn't indexed", () => {
    expect(placeHref("Royston", "Franklin")).toBe(searchHref({ q: "Royston" }));
    expect(placeHref("Jefferson", "Jackson")).toBe(searchHref({ q: "Jefferson" }));
  });

  it("searches for a same-named place in another county", () => {
    expect(placeHref("Buford", "Chatham")).toBe(searchHref({ q: "Buford" }));
  });

  it("searches for a place with no guide", () => {
    expect(placeHref("Savannah", "Chatham")).toBe(searchHref({ q: "Savannah" }));
  });
});
