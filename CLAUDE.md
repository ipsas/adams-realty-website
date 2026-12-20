@AGENTS.md

# Adams Realty — project notes

Website for Adams Realty, Inc., 69 Mill Street, Royston, GA: a brokerage serving Northeast Georgia
(homes, land, farms, lake and commercial property). Its listings (Georgia MLS IDX) cover all of Georgia;
statements about the firm stay Northeast Georgia. See README.md for setup and ARCHITECTURE.md for design.

- Stack: Next.js 16 App Router (read `node_modules/next/dist/docs/` — APIs differ from older versions:
  async `params`/`searchParams`, `proxy.ts` instead of middleware, `PageProps<"/route">` helpers),
  Tailwind CSS 4 (tokens in `src/app/globals.css`), Drizzle ORM + Postgres, Better Auth, MapLibre GL 6.
- Checks before committing: `npm run lint && npm run typecheck && npm test`; UI flows: `npm run test:e2e`
  (needs `npm run db:reset` and a dev server; set `PLAYWRIGHT_CHROMIUM_PATH` if browsers aren't installed).
  `npm test` includes the `*.db.test.ts` files, which run against a throwaway `<your db>_test` database
  on the local Postgres (created and dropped by vitest.config.mts), so Postgres must be running.
- Authorization lives in `src/lib/auth/permissions.ts` (pure, unit-tested). Every server action and
  staff page must call it; hiding UI is not enforcement.
- All listings (MLS sync, seed, dashboard) are written through `upsertListing` in
  `src/lib/listings/persist.ts` (the sync uses its batch form, `upsertListings`, the same code).
  MLS-sourced listings are read-only in the app. After a listing write outside the sync, call
  `updateTag(LISTINGS_TAG)` and `refreshPlaces` (see `listingsChanged` in server/actions/dashboard.ts).
- Search is URL-driven: `src/lib/search/params.ts` parses/serializes criteria; `query.ts` builds SQL.
- Market/brand settings live in `src/config/site.ts`: `coverage` (Georgia) is what the listings cover,
  `market` (Northeast Georgia, America/New_York) is the firm; Georgia MLS office `ADAM01`. Firm copy
  uses `market`, never `coverage`. Tours and "our agents" claims only in the firm's area
  (`isFirmArea`/`offersTours`). No "monthly cost" wording on the home page.
  The company facts in `site.ts` are real (hours, GREC license 6079 and the DMCA agent were
  provided by Adams Realty on 2026-10-02); anything not there is unknown — never invent it.
- Search engines index only the corridor: the nine places in `src/config/corridor.ts`, their guides,
  their listings (`isCorridorListing`/`corridorCondition`) and the 59 facet pages in
  `src/config/facets.ts` while they have enough homes (`src/lib/facets/state.ts`). Their copy
  (`facet-copy.ts`, `hub-copy.ts`, `sell-copy.ts` and `guides.ts` in `src/config`) is approved wording:
  don't reword it. `/sell/{place}` (while it has homes) and `/guides` are indexed too. Hubs and seller
  pages show no past sales: the site only has the firm's own. Every other guide, `/places` and every
  other listing, the firm's own included, stays 200 with `noindex, follow`, out of the sitemaps
  (`src/lib/seo/sitemaps.ts`) and unlinked as a guide from indexed pages (`corridorGuide`). Don't
  mention Royston or Franklin County in indexed copy outside the footer, nor in `/llms.txt` or
  `/llms-full.txt`. Any other town list comes
  from the listings (`getTopCities`, `/places`), never from code.
- Every call button is `CallLink` (`src/components/content/call-link.tsx`), which dials the office.
  A `tel:` link to the firm says where it is with `data-cta-position`; another organization's number
  (711, HUD) must not have it. The broker's cell is only ever an attribution line. No form in a hero
  (agent profiles keep theirs beside the profile). JSON-LD has one `RealEstateAgent` node, from the root layout:
  other nodes use `firmRef` or its `@id`, and none has the firm's address, Royston or Franklin County.
- IndexNow pings (`src/lib/seo/indexnow.ts`) go out only from the live site; tests mock `fetch`, and
  `npm run indexnow:bulk -- --live` is the owner's to run.
- Georgia MLS IDX rules (ARCHITECTURE.md → "Georgia MLS display rules"): every public listing
  query starts from `publicListing()`/`publicConditions()` (`src/lib/listings/visibility.ts`),
  photos go through `allowedPhotos`, every listing display names the listing firm in `text-sm`,
  and the mapper never reads `EXCLUDED_FIELDS`.
- All five seeded agents (`AGENTS` in `scripts/seed-data.ts`: Andrea Anderegg, broker; Emily Cooper;
  Avery McGarity; Erika Lane; Anitra Thompson) are real people. Their profiles hold only facts Adams
  Realty provided (and, for Andrea, her public profiles): never invent a bio, phone, email, photo,
  experience, area, language or stat. Missing ones stay empty and the UI leaves them out. All
  listings are fictional demo data.
- Drizzle renders column refs unqualified inside `select({...})` fields — use explicit
  `"listings"."id"` in correlated subqueries there.
- Responsive grids need an explicit `grid-cols-1` base so long nowrap text can't widen the page on mobile.
- Preview gate: while `PREVIEW_PASSWORD` is set, `src/proxy.ts` shows the public only `/preview` (`src/lib/preview-gate.ts`).
