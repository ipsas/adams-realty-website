import { telHref } from "@/components/content/contact";
import { site } from "@/config/site";
import { type UrlClass, urlClass } from "@/lib/seo/url-class";

/**
 * The tap-to-call count: what one tap on a phone number records. Three words from the fixed
 * lists below and nothing else: never the number, the page's address, the listing or anything
 * about the visitor. Pure and free of React and zod, so the browser and the route
 * (/api/telemetry/tel-click) share it.
 */

export const PAGE_CLASSES = [
  "home",
  "hub",
  "facet_feature",
  "facet_school",
  "listing",
  "seller",
  "search",
  "guide",
  "contact",
  "about",
  "agents",
  "other",
] as const;
export type PageClass = (typeof PAGE_CLASSES)[number];

/**
 * Where the link is. `compliance`: the firm's phones beside its own listings' attribution
 * (the only place the broker's cell shows). `inline`: in text, and any link without a position.
 */
export const CTA_POSITIONS = [
  "hero",
  "price",
  "card",
  "sticky_bar",
  "sidebar",
  "inline",
  "compliance",
  "header",
  "footer",
] as const;
export type CtaPosition = (typeof CTA_POSITIONS)[number];

/** `direct` is everything that isn't one of the others: no referrer, or any other site. */
export const REFERRER_CLASSES = ["google", "bing", "ai", "direct"] as const;
export type ReferrerClass = (typeof REFERRER_CLASSES)[number];

export type TelClick = {
  page_class: PageClass;
  cta_position: CtaPosition;
  referrer_class: ReferrerClass;
};

export const TEL_CLICK_PATH = "/api/telemetry/tel-click";

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

export function pageClass(path: string): PageClass {
  const c: UrlClass = urlClass(path);
  return isOneOf(PAGE_CLASSES, c) ? c : "other";
}

export function ctaPosition(value: string | null | undefined): CtaPosition {
  return isOneOf(CTA_POSITIONS, value) ? value : "inline";
}

/** The firm's numbers: counted even from a link that doesn't say where it is. */
const FIRM_HREFS = [site.phone, site.broker.cell].map(telHref);

/**
 * What a tap on a `tel:` link records, or null for one that isn't counted: another
 * organization's number (711, HUD), whose link has no position, and anything on the
 * dashboard, where staff call customers.
 */
export function tapOf(
  link: { href: string; position?: string },
  path: string,
  referrer: ReferrerClass,
): TelClick | null {
  if (path === "/dashboard" || path.startsWith("/dashboard/")) return null;
  if (!link.position && !FIRM_HREFS.includes(link.href)) return null;
  return {
    page_class: pageClass(path),
    cta_position: ctaPosition(link.position),
    referrer_class: referrer,
  };
}

/** Google's search sites (www.google.co.uk, news.google.com), not Gmail or its other apps. */
const GOOGLE = /^((www|m|images|news)\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$/;
/** Where "Sign in with Google" comes back from: part of the visit, not how it started. */
const SIGN_IN_HOST = "accounts.google.com";
/** Google's Android app sends its package name as the referrer. */
const GOOGLE_APP = "com.google.android.googlequicksearchbox";
const AI_HOSTS = ["chatgpt.com", "perplexity.ai", "copilot.microsoft.com"];

const onHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** The class of an address in `document.referrer`; empty or malformed is `direct`. */
export function classifyReferrer(referrer: string | null | undefined): ReferrerClass {
  if (!referrer || !URL.canParse(referrer)) return "direct";
  const host = new URL(referrer).hostname.toLowerCase();
  if (GOOGLE.test(host) || host === GOOGLE_APP) return "google";
  if (onHost(host, "bing.com")) return "bing";
  if (AI_HOSTS.some((h) => onHost(host, h))) return "ai";
  return "direct";
}

/**
 * How the visit started. A page opened from another page of the site has the site itself as
 * its referrer (or Google's sign-in page), so it keeps the class stored when this tab first
 * arrived.
 */
export function visitReferrer(
  referrer: string,
  origin: string,
  stored: string | null | undefined,
): ReferrerClass {
  const from = URL.canParse(referrer) ? new URL(referrer) : null;
  const internal = from?.origin === origin || from?.hostname === SIGN_IN_HOST;
  return internal && isOneOf(REFERRER_CLASSES, stored) ? stored : classifyReferrer(referrer);
}
