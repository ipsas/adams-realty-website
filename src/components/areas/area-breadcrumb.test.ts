import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AreaBreadcrumb } from "./area-breadcrumb";

const render = (props: { areaName: string; href?: string | null }) =>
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
        `<li class="truncate text-ink-soft"><a class="${LINK}" href="/areas/flowery-branch">Flowery Branch</a></li>` +
        "</ol></nav>",
    );
    expect(html).not.toContain("aria-current");
  });
});
