/**
 * Visitors that aren't a person, for the counts that should only count people: listing views
 * (src/server/actions/views.ts) and phone taps (/api/telemetry/tel-click). For counting only:
 * nothing here turns a visitor away, so crawlers, AI fetchers and link previews still get
 * every page (access is src/proxy.ts's and src/app/robots.ts's business).
 *
 * - Crawlers, link previewers and HTTP libraries, and a request that names nothing at all.
 * - Headless and automated browsers (HeadlessChrome, Playwright, Puppeteer, Selenium and
 *   WebDriver, PhantomJS, and the like), which run a page's scripts as a browser does and
 *   would otherwise count as people.
 */
// "bot" but not the CUBOT phones' model names ("Android 10; CUBOT X30").
const CRAWLER_UA =
  /(?<!cu)bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|lighthouse|python|curl|wget|httpclient|okhttp|node-fetch|axios|go-http-client|java\//i;

const AUTOMATION_UA =
  /headless|playwright|puppeteer|selenium|webdriver|phantomjs|slimerjs|htmlunit|cypress|jsdom|scrapy|zombie\.js|gtmetrix|\bptst\//i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua?.trim() || CRAWLER_UA.test(ua) || AUTOMATION_UA.test(ua);
}
