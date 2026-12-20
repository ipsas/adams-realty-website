import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { facets } from "@/config/facets";
import { guides, GUIDES_UPDATED } from "@/config/guides";
import { guideDescription, guideQuestions, resolveGuide } from "./resolve";

// /guides and /guides/{slug}: the server-rendered HTML, and JSON-LD that says the same.

const h = vi.hoisted(() => ({ indexed: new Set<string>() }));
vi.mock("@/lib/facets/pages", () => ({ getIndexedPaths: async () => h.indexed }));

const index = await import("@/app/(site)/guides/page");
const page = await import("@/app/(site)/guides/[slug]/page");
const props = (slug: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({}),
});
const render = async (slug: string) => renderToStaticMarkup(await page.default(props(slug)));
const graphOf = (html: string) => {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  return JSON.parse(scripts[0][1])["@graph"];
};
const ENTITIES: Record<string, string> = { "&quot;": '"', "&#x27;": "'", "&amp;": "&" };
const decode = (html: string) => html.replace(/&(?:quot|#x27|amp);/g, (e) => ENTITIES[e]);
/** What a reader sees: one line per heading, paragraph, list item and table cell. */
const linesOf = (html: string) =>
  decode(html.replace(/<\/(h1|h2|p|li|th|td|div)>/g, "\n").replace(/<[^>]+>/g, ""))
    .split("\n")
    .filter(Boolean);
const visibleCrumbs = (html: string) => {
  const nav = /<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/.exec(html)![0];
  return [...nav.matchAll(/>([^<>]+)</g)].map((m) => decode(m[1]).trim()).filter(Boolean);
};
const names = (crumbs: { itemListElement: { name: string }[] }) =>
  crumbs.itemListElement.map((c) => c.name);

beforeEach(() => {
  h.indexed = new Set(facets.map((f) => f.path));
});

describe("/guides/{slug}", () => {
  it.each(guides)("$slug: its title, description and canonical, indexable", async (guide) => {
    const meta = await page.generateMetadata(props(guide.slug));
    expect(meta.title).toEqual({ absolute: guide.title });
    expect(meta.description).toBe(guideDescription(guide));
    expect(meta.alternates?.canonical).toBe(`/guides/${guide.slug}`);
    expect(meta.robots).toBeUndefined();
  });

  it("is a 404 for any other slug", async () => {
    for (const slug of ["royston", "lake-lanier-docks", "constructor"]) {
      await expect(page.default(props(slug)), slug).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
    }
  });

  it.each(guides)("$slug: the answer, every question, the notes, then the call", async (guide) => {
    const html = await render(guide.slug);
    // From the H1, less the contents list, which repeats the headings.
    const text = linesOf(html.slice(html.indexOf("<h1")).replace(/<aside[\s\S]*?<\/details>/, ""));
    let from = 0;
    for (const part of [
      guide.h1,
      guide.answer,
      ...guide.sections.map((s) => s.heading),
      ...guide.notes.map((n) => n.text),
      guide.cta.heading,
      guide.cta.body,
    ]) {
      const at = text.indexOf(part, from);
      expect(at, part).toBeGreaterThanOrEqual(from);
      from = at + 1;
    }
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it.each(guides)(
    "$slug: the office's number in the hero, at the end and in the bar",
    async (g) => {
      const html = await render(g.slug);
      expect(new Set(html.match(/tel:[^"]+/g))).toEqual(new Set(["tel:+17062460053"]));
      const positions = [...html.matchAll(/data-cta-position="([a-z_]+)"/g)].map((m) => m[1]);
      expect(html.match(/<a [^>]*href="tel:/g)).toHaveLength(positions.length);
      expect(positions.filter((p) => p === "hero")).toHaveLength(1);
      expect(positions.at(-1)).toBe("sticky_bar");
      const closing = html.slice(html.indexOf('id="guide-cta-heading"'));
      expect(closing).toContain("Call (706) 246-0053</a>");
      expect(html).not.toContain("<form");
      expect(html).not.toMatch(/royston|franklin/i);
    },
  );

  it.each(guides)("$slug: opens other sites in a new tab, at the approved address", async (g) => {
    const html = await render(g.slug);
    const shown = [...html.matchAll(/<a href="(https:[^"]+)"([^>]*)>/g)];
    const approved = [...JSON.stringify(g.sections).matchAll(/\]\((https:[^)]+)\)/g)];
    expect(shown.map((m) => decode(m[1]))).toEqual(approved.map((m) => m[1]));
    for (const [, , attrs] of shown) expect(attrs).toContain('target="_blank" rel="noopener"');
  });

  it("drops links to pages that may not be indexed, and keeps the rest", async () => {
    h.indexed = new Set(["/areas/buford/no-hoa"]);
    const html = await render("no-hoa-homes-hall-county");
    const links = [...html.matchAll(/href="(\/areas\/[^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(["/areas/buford/no-hoa", "/areas/hall-county"]);
  });

  it.each(guides)("$slug: JSON-LD is an Article by the firm and its breadcrumbs", async (guide) => {
    const html = await render(guide.slug);
    const [article, crumbs] = graphOf(html);
    expect(article).toMatchObject({
      "@type": "Article",
      headline: guide.h1,
      description: guideDescription(guide),
      dateModified: GUIDES_UPDATED,
      author: { "@type": "RealEstateAgent", telephone: "+1-706-246-0053" },
    });
    expect(article.publisher["@id"]).toBe(article.author["@id"]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(names(crumbs)).toEqual(["Home", "Guides", guide.crumb]);
    expect(names(crumbs)).toEqual(visibleCrumbs(html));
  });

  // Both with every link shown and with the facet links dropped.
  it.each(guides)(
    "$slug: the FAQPage is word for word the questions on the page",
    async (guide) => {
      for (const indexed of [h.indexed, new Set<string>()]) {
        h.indexed = indexed;
        const html = await render(guide.slug);
        const faq = graphOf(html)[2];
        expect(faq["@type"]).toBe("FAQPage");
        const visible = new Map(
          [...html.matchAll(/<section id="[^"]+"[^>]*>([\s\S]*?)<\/section>/g)].map((m) => {
            const [heading, ...answer] = linesOf(m[1]);
            return [heading, answer.join("\n")];
          }),
        );
        const schema = faq.mainEntity.map(
          (q: { name: string; acceptedAnswer: { text: string } }) => ({
            question: q.name,
            answer: q.acceptedAnswer.text,
          }),
        );
        expect(schema).toEqual(guideQuestions(resolveGuide(guide, indexed)));
        for (const { question, answer } of schema) expect(visible.get(question)).toBe(answer);
      }
    },
  );
});

describe("/guides", () => {
  const html = renderToStaticMarkup(index.default());

  it("links the six guides, in the JSON-LD's order, and the office's number", () => {
    const links = [...html.matchAll(/href="(\/guides\/[^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(guides.map((g) => `/guides/${g.slug}`));
    const [collection, crumbs] = graphOf(html);
    expect(collection["@type"]).toBe("CollectionPage");
    expect(
      collection.mainEntity.itemListElement.map((i: { url: string }) => new URL(i.url).pathname),
    ).toEqual(links);
    expect(names(crumbs)).toEqual(visibleCrumbs(html));
    expect(html).toContain('data-cta-position="hero"');
    expect(html).toContain("data-call-bar");
    expect(html).not.toMatch(/royston|franklin/i);
  });

  it("is its own canonical", () => {
    expect(index.metadata.alternates?.canonical).toBe("/guides");
    expect(index.metadata.robots).toBeUndefined();
  });
});
