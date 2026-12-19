import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AreaBreadcrumb } from "./area-breadcrumb";

const render = (props: { areaName: string; href?: string | null; current?: string }) =>
  renderToStaticMarkup(createElement(AreaBreadcrumb, props));

const CHEVRON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right size-3.5 text-faint" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>';
const LINK = "inline-flex h-10 items-center hover:text-ink";

describe("AreaBreadcrumb", () => {
  // The area guide's own breadcrumb: the town is the current page, as before the gone page's link.
  it("shows the town as the current page, as plain text, without a link", () => {
    const html =
      '<nav aria-label="Breadcrumb"><ol class="flex items-center gap-1.5 text-sm text-muted">' +
      `<li><a class="${LINK}" href="/areas">Area guides</a></li>` +
      `<li aria-hidden="true">${CHEVRON}</li>` +
      '<li aria-current="page" class="truncate text-ink-soft">Flowery Branch</li></ol></nav>';
    expect(render({ areaName: "Flowery Branch" })).toBe(html);
    expect(render({ areaName: "Flowery Branch", href: null })).toBe(html);
  });

  it("links the town to its guide, styled like the Area guides link, when given an href", () => {
    const html = render({ areaName: "Flowery Branch", href: "/areas/flowery-branch" });
    expect(html).toBe(
      '<nav aria-label="Breadcrumb"><ol class="flex items-center gap-1.5 text-sm text-muted">' +
        `<li><a class="${LINK}" href="/areas">Area guides</a></li>` +
        `<li aria-hidden="true">${CHEVRON}</li>` +
        '<li class="flex min-w-0 text-ink-soft">' +
        '<a class="inline-flex h-10 min-w-0 items-center hover:text-ink" href="/areas/flowery-branch">' +
        '<span class="truncate">Flowery Branch</span></a></li>' +
        "</ol></nav>",
    );
    expect(html).not.toContain("aria-current");
  });

  it("adds the page under the town as the current one", () => {
    const town = { areaName: "Buford", href: "/areas/buford" };
    expect(render({ ...town, current: "No HOA homes" })).toBe(
      render(town).replace(
        "</ol>",
        `<li aria-hidden="true">${CHEVRON}</li>` +
          '<li aria-current="page" class="truncate text-ink-soft">No HOA homes</li></ol>',
      ),
    );
  });

  // The li's overflow:hidden (truncate) would clip the link's focus outline, drawn 2px outside it.
  it("truncates the linked town inside the link, so nothing around the link clips its focus ring", () => {
    const html = render({ areaName: "Flowery Branch", href: "/areas/flowery-branch" });
    const town = html.slice(html.lastIndexOf("<li"));
    expect(town.match(/truncate|overflow/g)).toEqual(["truncate"]);
    expect(town).toMatch(/<a [^>]*><span class="truncate">Flowery Branch<\/span><\/a>/);
  });
});
