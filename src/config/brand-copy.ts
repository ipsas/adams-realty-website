/**
 * Brand copy for item BR-B1: page titles, meta descriptions and the homepage eyebrow. They name
 * the area the firm works in, not its office's town, which only the footer names.
 */
import { BRAND_LEGAL_NAME } from "./brand";
import { site } from "./site";

const { region, state, focus } = site.market;

export const HOME_TITLE = `${BRAND_LEGAL_NAME} | ${focus.city} & ${focus.lake}, ${state} Real Estate Brokerage`;

export const HOME_DESCRIPTION = `${BRAND_LEGAL_NAME} is a ${region} real estate brokerage with homes, land, farms and lake property around ${focus.city} and ${focus.lake}, from ${site.mls.name}.`;

/** The eyebrow's two halves: the hero stacks them on narrow phones so the middle dot never dangles. */
export const HOME_EYEBROW_PARTS = [BRAND_LEGAL_NAME, region] as const;

export const HOME_EYEBROW = HOME_EYEBROW_PARTS.join(" · ");

export const CONTACT_TITLE = `Contact ${BRAND_LEGAL_NAME} | ${region} Real Estate`;

export const CONTACT_DESCRIPTION = `Call ${BRAND_LEGAL_NAME} at ${site.phone} or send a message. We help people buy and sell homes and land around ${focus.city} and ${focus.lake}.`;
