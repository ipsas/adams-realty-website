/**
 * Spam signals for the public forms (tour/question/contact, valuation,
 * listing reports, sign-up, saved searches). Pure: the forms add the fields
 * (src/components/ui/spam-guard.tsx), the server reads them here, and the
 * counting lives in ./form-guard.ts.
 *
 * - Honeypot: a field people never see or fill (`website`). Form-filling
 *   robots fill every field.
 * - Time to submit: when the form opens, the page fetches a signed token of
 *   the server's time (`formToken`, ./form-token.ts) and sends it back with the
 *   form; the server measures from it on its own clock, so the visitor can't
 *   claim a time. A form sent faster than a person can read and type, or with
 *   no valid token (posted straight to the server, not from the page), is
 *   suspect; so is a lead on a token that already carried several
 *   (FORM_TOKEN_MAX_LEADS).
 * - Content: the SEO pitches the office already received through the site
 *   ("your site isn't in Google's index", "improve your search visibility",
 *   with a link), and web-design, agency and other cold sales pitches ("your
 *   website looks outdated, we can redesign it for $499"). Only from senders
 *   who aren't customers.
 * - Cloudflare Turnstile, when configured (./turnstile.ts): an invisible check
 *   the lead forms run in the browser, whose token the server verifies.
 *
 * Suspected spam is kept, flagged, and never emailed (src/lib/leads/submit.ts).
 */

export const HONEYPOT_FIELD = "website";
/** The form's timer token (./form-token.ts), from GET /api/form-token. */
export const FORM_TOKEN_FIELD = "formToken";
/**
 * A page whose timer token is older than this when it comes back into view fetches a
 * fresh one (`useFormTimer`), well before the token's day is up (FORM_TOKEN_MAX_AGE_MS).
 */
export const FORM_TOKEN_REFRESH_MS = 12 * 3_600_000;
/** The header sign-up sends the token in, since Better Auth's body is its own. */
export const FORM_TOKEN_HEADER = "x-form-token";

/** Minimum time, in ms, a person needs between the form appearing and sending it. */
export const MIN_FILL_MS = {
  /** Tour, question, contact, valuation and report forms: at least a name and an email to type. */
  message: 3_000,
  /** Name, email and a password. */
  signUp: 2_000,
  /** The save-search dialog comes pre-filled; timed from when the search page opened. */
  saveSearch: 2_000,
} as const;

export type SpamReason =
  | "honeypot"
  | "too-fast"
  | "no-timer"
  | "reused-timer"
  | "seo-pitch"
  | "pitch"
  | "turnstile-missing"
  | "turnstile-failed"
  | "turnstile-error";

/** How the dashboard explains each reason. */
export const SPAM_REASON_LABELS: Record<SpamReason, string> = {
  honeypot: "Filled in a hidden field that people never see",
  "too-fast": "Sent seconds after the form opened, faster than a person types",
  "no-timer": "Sent straight to the server, not from the form on the page",
  "reused-timer": "Sent with a form timer already used for several messages, as scripts do",
  "seo-pitch": "An SEO or search-ranking sales pitch from someone the office hasn't worked with",
  pitch:
    "A web-design, agency or other sales pitch to the office, from someone it hasn't worked with",
  "turnstile-missing": "Sent without the browser check the form runs, as scripts do",
  "turnstile-failed": "Failed the browser check the form runs (Cloudflare Turnstile)",
  "turnstile-error":
    "The browser check (Cloudflare Turnstile) couldn't be confirmed, so this was held for review",
};

export const isSpamReason = (v: string): v is SpamReason => v in SPAM_REASON_LABELS;

/** Parses the reasons stored on a lead (`metadata.spam`, comma-separated). */
export function parseSpamReasons(value: string | null | undefined): SpamReason[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(isSpamReason);
}

/**
 * The honeypot and timing reasons for one submission. `elapsedMs` is what the server
 * measured from the form's token (`formTokenElapsed`): null when there was no valid one.
 */
export function formSignals(input: {
  honeypot: string | null | undefined;
  elapsedMs: number | null;
  minMs: number;
}): SpamReason[] {
  const reasons: SpamReason[] = [];
  if (input.honeypot?.trim()) reasons.push("honeypot");
  if (input.elapsedMs === null) reasons.push("no-timer");
  else if (input.elapsedMs < input.minMs) reasons.push("too-fast");
  return reasons;
}

/** Phrases from SEO sales pitches. Each one found is a hit. */
const SEO_PATTERNS: RegExp[] = [
  // Upper case only: "Seo" is also a Korean name.
  /\bSEO\b/,
  /search[- ]engine (optimi[sz]ation|rankings?|results|visibility)/i,
  /\bsearch (visibility|rankings?)\b/i,
  /\bgoogle['’]?s? (index|search results|first page|rankings?)\b/i,
  /\b(first|top|1st) page (of|on) google\b/i,
  /\bpage (one|1) (of|on) google\b/i,
  /\b(not|n['’]t) (showing up|appearing|visible|indexed|ranking|ranked)\b[^.!?\n]{0,30}\b(google|search)/i,
  /\bindexed (on|by|in) google\b|\bgoogle index(ing)?\b/i,
  /\bbacklinks?\b/i,
  /\borganic (traffic|rankings?|leads|reach)\b/i,
  /\bdomain authority\b/i,
  /\b(website|web site|site) (traffic|redesign|audit)\b/i,
  /\bdigital marketing\b/i,
  /\bguest post/i,
];

const LINK = /\bhttps?:\/\/\S+|\bwww\.[a-z0-9-]+\.[a-z]{2,}\S*/gi;

export function countLinks(text: string): number {
  return text.match(LINK)?.length ?? 0;
}

export function seoHits(text: string): number {
  return SEO_PATTERNS.filter((re) => re.test(text)).length;
}

/**
 * An SEO pitch: an SEO phrase and a link, or two different SEO phrases.
 * Callers apply it only to senders who aren't customers.
 */
export function isSeoPitch(text: string | null | undefined): boolean {
  if (!text) return false;
  const hits = seoHits(text);
  return (hits >= 1 && countLinks(text) >= 1) || hits >= 2;
}

/**
 * Web-design, agency and other cold sales pitches to the office. A pitch is told by what it
 * does, not by its trade's words: buyers work in web design too, sellers ask how their home
 * will be marketed, and people tell the office its site is broken. `isSolicitationPitch` reads
 * a message in layers:
 *
 * 1. Quoted text is set aside: a person forwarding a pitch ("I got 'we can redesign your
 *    website for $499', is that you?") isn't making one, nor is anyone reporting a pitch.
 * 2. A message about a property or a move (a house, a place, a lot, acres, a showing, a budget,
 *    a rent, pre-approval, buying, selling or retiring, an address, an agent to talk to), or
 *    from an agent asking to join, is a lead, whatever else it says. Only a vendor pitch (step
 *    4) can still be one, once the words such pitches use about the office's business ("your
 *    listings", "books showings") are set aside.
 * 3. Explicit pitch signals (`pitchSignals`), each a group of phrases counted once: who is
 *    writing (`vendor`), the trade's products (`service`), a critique of the office's site
 *    (`critique`), "I can fix that" (`fix`), an offer to work on the office's site (`work`),
 *    the cold email's close and small print (`ask`), promised growth (`results`) and the
 *    work's price (`price`, never a home's, a budget, a rent or an HOA's). Two signals other
 *    than `fix`, one of them `work`, `ask`, `results` or `price`, or a critique with a fix.
 * 4. A vendor pitch to the office as a business: an offer bound to what it sells ("we build
 *    custom real estate websites", "our AI receptionist answers every call", "I'm a real estate
 *    photographer"), aimed at the office or agents ("for brokerages", "your agents") or with a
 *    sales close ("free 14-day trial", "$25 per photo", "packages start at $199").
 * 5. Otherwise, a message about the office's web presence (its site, homepage, SEO, social
 *    media; web design and its tools) in a seller's voice ("I'd love to help you", "we build",
 *    "my agency"), or from someone in the trade with a critique and a close.
 *
 * Each step's words are a business's, never a visitor's: "I'd love to talk", "I can do
 * Saturday", "text me", "your website is great" and "worth a quick call?" are what buyers write.
 *
 * A web designer asking about a house, a seller asking about Facebook ads and a landing page,
 * and "your site isn't responsive on my phone, how do I fix this?" stay leads. Callers apply
 * it only to senders who aren't customers.
 *
 * The patterns are built on first use, on the server: this module is in the browser's bundle
 * too (the forms' field names), which never needs them.
 */
export type PitchSignal =
  "vendor" | "service" | "critique" | "fix" | "work" | "ask" | "results" | "price";

const OFFERS: ReadonlySet<PitchSignal> = new Set(["work", "ask", "results", "price"]);

const re = (source: string) => new RegExp(source, "i");
/** The office's own site: "your website", "your current home page". */
const YOUR_SITE = String.raw`your (?:current |existing |old |whole )?(?:web ?site|site|web ?page|home ?page)`;
/** A site as a thing to build: "a website", "a landing page" (not "a site visit"). */
const A_SITE = String.raw`(?:a|an) (?:(?:(?:brand new|new|modern|better|professional|custom|responsive|stunning|fresh|beautiful|high[- ]converting|mobile[- ]friendly|free)[ ,]+){0,3}(?:web ?site|landing page|home ?page)|(?:(?:brand new|new|modern|better|professional|custom|responsive|stunning|fresh|beautiful|high[- ]converting|mobile[- ]friendly)[ ,]+){1,3}site\b(?![- ](?:built|visit|plan|survey|work|prep|map|tour)))`;
/** Work a pitch offers on what the office has online. */
const YOUR_ONLINE = String.raw`your (?:(?:current|existing|old|outdated|whole|business(?:['’]s)?|company(?:['’]s)?|real estate|online|social media)[ ,]+){0,2}(?:web ?site|site|web ?page|home ?page|landing pages?|online presence|web presence|google (?:business )?(?:profile|listing)|social media|instagram|seo|online marketing|digital marketing|(?:monthly |weekly )?newsletters?|email campaigns?|ad campaigns?|ads|star rating|reviews)`;
/** Not inside an inverted question ("can we update them?", "how do I fix this?"). */
const NOT_ASKED = String.raw`(?<!\b(?:do|does|did|can|could|should|would|will|how|where|may|shall|if|when|what|why|whether)\s)`;
/**
 * "I'd love to", "we can", "our team could": an offer, with its modal (a bare "I fix" is
 * also in "how do I fix this?"), and not an inverted question ("can we update them?").
 */
const WE_OFFER = String.raw`${NOT_ASKED}\b(?:i|we|our team|my team)(?:['’]d| would| can| could| will|['’]ll| am able to| are able to)(?: (?:love|like|be (?:happy|glad|able)) to)?`;
/** The trade, as someone's job or firm (not a software engineer or a land developer). */
const TRADE = String.raw`(?:web ?(?:site )?(?:designer|developer|design(?:ing)? (?:company|agency|studio|firm|team|business|shop)|development (?:company|agency|studio|firm|team|shop)|agency|studio)|(?:ui|ux|ui\/ux|ux\/ui) (?:designer|consultant|expert|specialist)|(?:full[- ]stack|front[- ]end|back[- ]end|wordpress|shopify|wix|squarespace|webflow|php|laravel|mobile app)(?: and \w+)? (?:developer|expert|designer|specialist)s?|(?:web|software|app|digital) development (?:company|agency|team|firm|shop|house)|(?:digital|seo|social media|email|internet|online|performance|growth|full[- ]service) marketing (?:agency|company|team|firm|consultancy)|(?:digital|creative|branding|design|web|marketing|advertising|seo|growth|lead generation) (?:agency|studio)|(?:seo|ui\/ux|conversion) (?:consultant|specialist|expert|company)|social media manager|software house|team of (?:\d+\+? )?(?:[\w-]+ )?(?:designers|developers)|freelancer (?:from|on) (?:upwork|fiverr)|freelance (?:web|wordpress|graphic|ui|ux|seo)[\w ]{0,12}?(?:designer|developer)|(?:real estate|listing|drone|architectural) (?:photographer|videographer))`;
/** The products such pitches sell. */
const PRODUCT = String.raw`(?:web ?(?:site )?(?:design|development|redesign|re-design|maintenance|audits?)|seo|digital marketing|social media (?:marketing|management|posting)|app development|ui\/ux|landing pages|ppc|google ads|facebook ads|paid ads|branding|speed optimi[sz]ation|virtual staging|(?:real estate|listing) photography|ai (?:automation|chat)|(?:seller|buyer|motivated seller|exclusive) leads|cold callers|lead generation|review generation)`;
/** A price under $10,000 that isn't the start of a range ("$250-300k") or "$300 grand". */
const AMOUNT = String.raw`\$\s?(?:\d{1,3}|\d,\d{3})(?:\.\d{2})?(?![\d,]|\.\d|\s?(?:k|m|million|thousand|grand)\b|\s?(?:-|–|to|and)\s?\$?\d|\s\d{3}\b)`;
/** Between a product and its price: nothing about a home's money. */
const NOT_A_HOMES = String.raw`(?:(?!\b(?:rent|rental|lease|hoa|dues|fees?|deposit|down|mortgage|budget|asking|listed|lot|acres?|offer|price[ds]?|payment|closing|taxes|utilities)\b)[^.!?\n])`;
/** Not "your website" or "on the site": the office's site, which buyers quote prices from. */
const NOT_OURS = String.raw`(?<!\b(?:your|the|on|from|via|through|our|my) )`;

/** Step 1: quoted text, 15 characters or more ('I'm' and "don't" aren't quotes). */
const QUOTED = String.raw`“[^”]{15,}?”|"[^"\n]{15,}?"|(?<![\w'‘’])['‘](?=\S)[^\n]{15,}?(?<=\S)['’](?![\w])`;
/** Step 2: a property, a move or a job at the office: what a lead is about. */
const LEAD_INTENT = String.raw`\b(?:houses?\b(?<!(?:software |in[- ]|publishing |production |design |web |dev )houses?)|propert(?:y|ies)\b(?! (?:search|videos?|photos?|photography|marketing|descriptions?|web ?sites?|portals?|data|tours?|management software)\b)|(?:the|this|that|her|his|our|my|their|a few|some|two|three|any) places?\b|on the market|(?:the|this|that) listing\b|ready to (?:sell|buy|move|downsize|list)|downsiz\w*|retir(?:e|ed|ing|ement)\b|waterfront|lake ?(?:front|homes?|house|lots?|place|cabin)\b|lake (?:hartwell|russell|burton|rabun|lanier|oconee|seed|yonah)|\bdocks?\b|(?:talk|speak|meet|work) (?:to|with) (?:someone|an agent|the agent|one of your agents|your agents?|a realtor)\b|which agent|listing agent|one of your agents|(?:tour|walk|visit) (?:it|them|the|this|that)\b|(?:see|look at) (?:it|them) (?:this|next|on|in person|again|before|tomorrow|today|saturday|sunday|over the)\b|want to see (?:a few|two|three|what['’]s (?:out there|available|for sale|on the market))\b|time to (?:see|walk|tour|look at|visit|view)\b|first (?:home|place)\b|internet\b(?! (?:marketing|presence|agency))|upload speeds?|cell (?:coverage|service|signal)|cabin|cottage|condo|townhouse|duplex|mobile home|manufactured home|lots?\b(?! (?:of|more|better|faster|easier|less|cheaper)\b)|acres?|acreage|farm\b(?! (?:area|brokers|agents))|farmland|tract|parcel|land (?:for sale|in|on|near|around)|bed(?:room)?s?|bath(?:room)?s?|\dbr\b|sq(?:uare)? ?f(?:ee)?t|showings\b(?<!(?:schedules?|books?|booking|scheduling|increases?|more|gets?|drives?|boosts?) showings)|(?:a|the|private|another|first) showing\b|showing (?:on|for|at|of|this|tomorrow|today)\b|tour (?:of|the|it|this)|(?:see|view|look at|visit) (?:the|it|this|that) (?:house|home|property|place|lot|land)|pre-?approv\w*(?<!business (?:has been|is|was) pre-?approv\w*)|mortgage|lender|down payment|(?:my|our) budget|budget (?:is|of|around|up to|under)|under \$\d|rent(?:al|ing)?s?\b(?<!furniture rentals?)(?! (?:billboard|ad|space)\b)|lease|relocat\w*|moving (?:to|here|from)|move (?:to|here)|buy(?:ing)?\b(?! (?:a |some |one )?(?:links?|backlinks?|ads?|space|you)\b)(?<!home buying)|purchas(?:e|ing) (?:a|the|our|my)|sell(?:ing)? (?:my|our|the|a|it)|list(?:ing)? (?:my|our|it|them|the)|closing (?:costs?|date|day)|close on|make an offer|offer (?:on|for|of) (?:the|this|that|it|your|a)\b|offer (?=\$)|(?:our|my) offer\b|(?:make|made|put in|submit|submitted|write|wrote|accept|accepted|got|received|have) an? (?:\w+ )?offer\b|still (?:available|for sale)|for sale|appraisal|survey|perc|septic|well water|school(?:s| district)|hoa\b|mls\s?#?\d|\d{1,5} [A-Z][a-z]+ (?:Rd|Road|St|Street|Dr|Drive|Ln|Lane|Hwy|Highway|Ct|Court|Way|Blvd|Pkwy|Cir|Trl|Pl)\b|(?:Hwy|Highway) \d+|licensed (?:agent|realtor)|as an agent|(?:my|real estate) license|join(?:ing)? (?:adams realty|your (?:office|brokerage|team|firm))|about joining|(?:a|lower|better|commission) split|(?:are you|is the office) hiring|open positions?|internship|my resume|office space|commercial (?:space|property|building)|storefront|retail space|historic building|warehouse|inspection|inspector|title (?:company|work)|escrow|earnest money|home valuation|market analysis|what (?:my|our) (?:house|home|property|land) is worth|value of (?:my|our)|vacation home|second home|weekend (?:place|home|cabin)|fixer[- ]uppers?|older home|homes? (?:for sale|in|on|near|under|with|that)|(?:my|our) (?:home|house|property|place|land|farm|lot)|before listing|(?:fast|good|reliable|high[- ]speed) internet|internet (?:service|provider|speed)s?|fiber|broadband|wifi|work (?:from home|remotely)|home office|two offices|have (?:a |my )?(?:georgia )?license|as (?:an? )?agent|been an? (?:agent|realtor)|(?:i['’]m|i am) an? (?:licensed )?(?:agent|realtor|broker)\b|apartment|pet friendly|references)|\$\s?\d{2,3},\d{3}\b|\$\s?\d+(?:\.\d+)?\s?(?:k|m|million)\b`;
/** Step 4: words vendor pitches use about the office's business, set aside before step 2. */
const VENDOR_PHRASES = String.raw`\byour (?:next |upcoming |acreage |land |farm |lake |luxury |new |old )?(?:listings?|showings?|clients|agents|sellers|buyers|leads)\b|\b(?:land|farm|acreage|lake|luxury|property)(?: and \w+)? listings\b|\bbooks? (?:showings|appointments)\b|\bhomeowners (?:in your (?:area|zip(?: code)?|market|county)|who (?:want|need|are|requested)|ready to sell|looking to sell)\b|\bafter closing\b|\bready to (?:move|sell|buy)\b|\b(?:lake|luxury) homes\b|\bhomes? sell faster\b|\btour homes\b`;
/** Step 4: aimed at real estate offices or agents. */
const VENDOR_TARGET = String.raw`\b(?:for|with|to|supports?) (?:local |busy |independent |small |busy )?(?:real estate )?(?:agents|realtors|brokers|brokerages|offices|teams|professionals|investors|firms|companies)\b|\breal estate (?:agents|brokers|brokerages|offices|professionals|teams|firms|companies|businesses|investors|company)\b|\bbrokers using\b|\byour (?:agents|clients|calendar|crm|listings|business|company|brokerage|next listing|old leads|past clients|property videos|inbox|database|sphere)\b|\battention brokers\b`;
/** Step 4: a seller's voice. */
const VENDOR_VOICE = String.raw`${NOT_ASKED}(?:\b(?:we|i) (?:provide|offer|generate|produce|print|deliver|film|shoot|specialize in)\b|\bwe (?:create|build|sell|edit|place)\b|\b(?:i|we) can (?:provide|create|edit|remove|post)\b|\bour (?:ai|software|platform|app|crm|cold calling team|callers|assistants|service|program|system|tool|sms platform|agency|reel|packages?|retargeting|isa team|va|vas)\b|\bmy (?:rate|rates|portfolio|services)\b|\b(?:i['’]m|i am) (?:an? )?(?:[\w-]+ ){0,3}?(?:photographer|videographer|drone pilot|virtual assistant|remote assistant|coordinator|video editor|content creator|graphic designer|bookkeeper|growth manager|copywriter)\b|\b(?:photographer|videographer|pilot|assistant|editor) here\b|\b(?:i['’]m|i am) (?:reaching out|writing) (?:from|on behalf of) (?:a|an|our)\b)`;
/** Step 4: a close. */
const VENDOR_CLOSE = String.raw`\$\s?\d+(?:\.\d{2})?\s?(?:\/|per |an? )\s?(?:mo|month|hr|hour|shoot|plan|record|lead|appointment|county|image|photo|file|post|week)\b|\bstarting at \$|\bfrom \$\d|(?:^|[.!?,]\s*)interested\?|\bwant to (?:learn more|try)\b|\bwould you like to try\b|\brequest a quote\b|\bprice sheet\b|\bfree (?:sample|trial|consultation|demo|report|strategy|\d+[- ]day trial)|\btry it free\b|\bcancel any ?time\b|\bmoney back\b|\bpay per\b|\bno (?:contracts?|upfront)\b|\bbook your (?:first|next)\b|\b(?:a|free|quick|short|\d+[- ]min(?:ute)?) demo\b|\bdemo (?:call|account)\b|\blet me know if you(?:['’]re| are) interested\b|\breply (?:yes|and)\b|\bcollaboration\b|\bfeatured placement\b|\bopen to a (?:quick )?(?:chat|call)\b|\bcan i (?:share|send|show) you (?:some info|more info|our|my|a few examples|samples)\b|\bwant (?:me to (?:send|set|call)|a free|our)\b|\bschedule a call\b|\bquick walkthrough\b|\bhope to work with you\b|\bwould love to (?:shoot|film|work)\b|\bcheck (?:out )?my work\b|\bkindly share\b|\bif you(?:['’]re| are) hiring\b`;
/** Step 5: the office's web presence, and web design and its tools. */
const SITE_TOPIC = String.raw`\b(?:your|ur) (?:(?:current|existing|old|whole|company['’]?s?|business['’]?s?|real estate|brokerage['’]?s?|office['’]?s?|online|own|main)\s)?(?:web ?site|site|home ?page|web ?pages?|online presence|web presence|seo|google (?:business )?(?:profile|listing|ranking)|social media|instagram|branding|lead flow|traffic|template|online marketing|digital marketing|star rating)\b|\badamsrealty\.com\b|\b(?:web ?sites?|web design|website design|re-?design(?:ing|s)?|landing pages?|web development|web developer|web designer|wordpress|webflow|squarespace|shopify|wix|idx|seo|ui\/ux|ux design|google ads|facebook ads|ppc|social media (?:marketing|management|manager)|lead gen(?:eration)?|lead capture|marketing agency|digital agency|digital marketing|design (?:studio|agency)|chat ?bots?|ai (?:receptionist|chat|voice)s?|(?:marketing|ai) automation|mobile optimi[sz]ation|core web vitals|page ?speed|web hosting|hosting (?:plans?|packages?|provider|and maintenance)|ssl certificate|home ?page|online presence|web presence|design and development|web and mobile|(?:design|development|creative|web|digital) studio|(?:their|its) (?:online presence|web ?sites?)|adams realty['’]s (?:web ?site|site|online))\b`;
/** Step 5: a seller's voice about it. */
const SELLER_VOICE = String.raw`${NOT_ASKED}(?:\b(?:i|we)(?:['’]d| would) (?:love|like|be (?:happy|glad)) to (?:help (?:you|your (?:business|brokerage|office|team|agents))|build|design|redesign|create|work (?:with you|on)|partner with|show you (?:how|what|a few|some|my|our)|send you (?:a|my|our|some) (?:mock-?up|proposal|audit|ideas|samples|portfolio|report)|be your (?:go-to|web|designer|developer|photographer|marketing|partner))\b|\b(?:i|we|our team|my team) (?:can|could|will) (?:help (?:you|your (?:business|brokerage|office|team|agents|site|web ?site))|show you how|build|design|redesign|create (?:a|an|your|you)|fix (?:it|that|this|them|your)|get (?:you|it) (?:more|ranking)|set (?:it|this|you) up|speed (?:it|up)|improve (?:it|your)|send you (?:a|some) (?:ideas|mock-?up|report|audit|proposal|examples|samples|portfolio)|develop|turn (?:it|your)|boost|double|triple|migrate|rebuild|modernize|optimi[sz]e|launch|run your|grow (?:it|your)|bring (?:you|in))\b|\bwe (?:build|design|develop|redesign|specialize in|change that|fix that|do (?:mobile|web|seo|website|design|development))\b|\bi (?:specialize in|do (?:mobile|web|seo|website)|handle (?:updates|fixes|websites)|build (?:those|these|them|realtor|real estate|custom|sites for|websites for (?:realtors|real estate|brokerages|agents)))\b|\b(?:we['’]re|we are)(?: (?:a|an|the))?(?: [\w-]+){0,3}? (?:web|design|digital|marketing|seo|creative|development|software|branding|media|video|photography|tech|it|ai)(?: and \w+)? (?:designers|developers|agency|studio|consultancy|company|firm|house|team)\b|\bteam of (?:\d+\+? )?(?:[\w-]+ )?(?:designers|developers)\b|\b(?:i['’]m|i am) (?:a|an) (?:[\w-]+ ){0,3}?(?:web|wordpress|webflow|shopify|squarespace|wix|seo|ui\/ux|ux|conversion(?: rate)?|marketing|growth|digital|social media|automation|ai|full[- ]stack|front[- ]end)\b[\w /-]{0,25}?(?:consultant|specialist|expert|strategist|developer|designer)\b[^.!?\n]{0,40}?\b(?:i|and) (?:can|could|would|will|['’]d)\b|\b(?:my|our) (?:agency|studio|portfolio|packages|rates|services)\b|\b(?:my|our) (?:design|web|marketing|seo|dev(?:elopment)?|creative) (?:team|company|firm|business)\b|\bhire (?:me|us)\b|\b(?:i|we)(?:['’]ve| have)? (?:just )?(?:recorded|put together|prepared|made|created|built|designed|mocked up) (?:a |an |some )?(?:(?:quick|short|free|rough|new|\d+[- ]min(?:ute)?)[ -]+)*(?:loom|mock-?ups?|concepts?|audit|prototype|redesign)\b|\bjust (?:finished|launched|wrapped up) (?:a |another )?(?:project|site|website|redesign)\b|\b(?:would|['’]d) (?:really )?love (?:to|the opportunity to) (?:help you|build|redesign|refresh|improve|be your (?:go-to|web|designer|developer))\b|\b(?:i|we)(?:['’]ll| will| could| can| would)? (?:redo|rebuild|redesign|refresh|revamp|build|design|create) (?:it|one|a new one|(?:a )?new web ?site)\b|\bhappy to (?:fix|redo|rebuild|redesign|build|design|clean (?:it |all of (?:that|it) )?up)\b|\b(?:i|we)(?:['’]d like| would like| want) to offer you\b|\b(?:i|we) can get (?:it|your [\w ]{1,20}?) (?:above|to|under|below) \d+|\b(?:and|&) (?:can|could|will) (?:fix|resolve|redo|rebuild|improve) (?:it|that|this|them)\b|\b(?:i am|i['’]m) (?:an? )?expert\b|\b(?:i|we) (?:do|make) (?:web ?sites?|this professionally|good web ?sites?)\b|\bthat['’]s what (?:we|i) do\b|\b(?:i|we)(?:['’]ve| have) (?:built|designed|launched|redesigned|relaunched|rebuilt) (?:[\w-]+ ){0,3}?(?:sites|web ?sites|portals)\b|\bwe (?:refresh|revamp|audit|rebuild|redesign)\b|\b(?:a |our |my )?case study\b|\bcheap price\b)`;
/** Step 5: a close. */
const CLOSE = String.raw`\bcontact me for (?:a|more)\b|\breach out (?:anytime|any time)\b|\bhit me up\b|\blmk\b|\bdm me\b|\blet me know if you['’]d like (?:a quote|details|to (?:move forward|see))|\bwant (?:details|to see (?:some )?examples|me to send)\b|\bopen to it\?|\binterested\?|\bcan we talk\?|\blet['’]s (?:chat|talk|connect|make it happen)\b|\bwaiting for your (?:positive )?response\b|\bplease share\b|\bworth a (?:quick )?conversation\b|\bwould you have a few minutes\b|\bfeel free to reach out\b|\breply for\b|\bmind if i send\b|\bcan i share\b|\bshare references\b|\bthrow my hat in the ring\b|\bcould be next\b|\bplease reply\b|\breply me\b|\bgive (?:us|me) (?:an )?opportunity\b|\bif you have (?:any )?(?:project|requirement)s?\b`;
/** Step 5: after a critique from someone in the trade, "I'd love to meet and talk about it". */
const SOFT_CLOSE = String.raw`\b(?:i|we)(?:['’]d| would) love to (?:meet|chat|talk|connect|grab coffee|discuss)\b|\bwould you be open to\b|\bworth a (?:quick |short )?(?:call|chat|conversation)\b`;
/** Step 5: "I'm Daniel with BlueOrbit Digital" (capitals matter here). */
const COMPANY_NAME =
  /\b(?:at|with|from) [A-Z]\w*(?: [A-Z]\w*)? (?:Digital|Web|Studio|Media|Creative|Labs|Solutions|Marketing|Agency|Design|Co)\b/;

/** Step 4: what vendors sell, as the object of an offer. */
const OFFER_PRODUCT = String.raw`(?:(?:custom |modern |real estate |new |high[- ]converting )?(?:web ?sites?|landing pages|mobile apps?|apps)|idx (?:web ?sites?|search|integration|plugin|upgrade)|crms?|software|chat ?bots?|ai (?:receptionists?|voice agents?|assistants?)|(?:seller|buyer|motivated seller|exclusive|probate|expired|fsbo|pre-?foreclosure|homeowner|absentee owner|verified)[\w -]{0,20}?(?:leads|lists)|leads (?:for|to) (?:you|your|agents|realtors|brokers)|cold call(?:ing|ers)|callers|isas?|virtual assistants?|listing (?:appointments|coordination|descriptions|videos|photography|photos)|seller appointments|social media(?: management| marketing| posts| content)?|(?:\d+ )?(?:custom )?posts|reels|(?:cinematic |listing |property |walkthrough |branding )?videos|(?:hdr |listing |property |aerial |twilight )?(?:photos|photography)|drone (?:photos|video|footage|photography)|(?:3d |virtual |matterport )+tours|floor plans|(?:photo|video|drone|media|marketing|listing)(?:,? (?:and |& )?(?:photo|video|drone|media))* packages|(?:negative |bad |fake |more |5-star |google )+reviews|google business profiles?|online directories|directories|(?:video )?testimonials|(?:dedicated |remote |offshore |pre-vetted |pre-trained |real estate |virtual )+(?:developers|engineers|designers|programmers|assistants)|(?:custom |modern |new |real estate )+sites|(?:virtual|home) staging|(?:facebook |instagram |google |ppc |paid )?ad(?:s| campaigns)|seo|(?:digital |email |internet )?marketing(?: services| campaigns)?|blog posts|copywriting|logos?|branding|graphics|flyers|postcards|newsletters|redesigns?|wordpress|website maintenance|web hosting|review (?:generation|management|requests)|reputation management|transaction (?:coordination|management)|bookkeeping|headshots|skip trac(?:ing|ed)|working capital|business (?:funding|loans?)|merchant cash advances?|commission advances?)\b`;
/** Step 4: "we build custom real estate websites", "I manage social media for agents". */
const OFFER_CLAUSE = String.raw`${NOT_ASKED}(?:\b(?:we|i|our (?:team|company|agency|studio|firm)(?: at [A-Z]\w+)?|my (?:team|company|agency|studio))(?:['’]d love to|['’]d like to| would love to| can| could| will|['’]ll| also| now| currently| are| am|['’]re|['’]m)? (?:build|built|design|create|develop|provide|offer|sell|generate|manage|produce|handle|write|shoot|film|edit|deliver|run|do|make|supply|install|send|place|list|remove|turn|specialize in|offering|providing|building|selling|creating|generating|help (?:you )?(?:with|get|build|grow))\b(?! (?:my|our|their|his|her) own\b)|\b(?:my|our) (?:[\w-]+ ){0,2}?(?:team|company|agency|studio|firm|platform|system|software|app|service|ai|receptionist|assistant|chat ?bot|bot|callers|ads)(?: at [A-Z]\w+)? (?:builds|creates|designs|develops|provides|offers|sells|generates|manages|produces|handles|writes|delivers|runs|sends|calls|answers|books|sets|captures|responds|lets|places|finds|monitors|posts|turns|specializes in|can (?:call|answer|book|set|send|deliver|build|create|handle|manage))\b|\b(?:company|agency|firm|studio|team) (?:that |which )?(?:offering|providing|specializing in|builds|sets up|provides|offers|creates|manages|runs|specializes in)\b|\b(?:i|we)(?:['’]d| would) (?:love|like) to feature (?:you|your|adams realty)\b)(?:[^.!?\n]{0,50}?)\b${OFFER_PRODUCT}`;
/** Step 4: "we help brokerages…", "I help realtors…". */
const HELP_CLAUSE = String.raw`${NOT_ASKED}\b(?:we|i|our (?:team|company|agency))(?: can)? (?:help|helps|support|supports|work with|partner with) (?:[\w-]+ ){0,3}?(?:businesses|realtors|agents|brokers|brokerages|real estate (?:offices|teams|companies|firms|professionals))\b`;
/** Step 4: who is writing, as a trade. */
const IDENT = String.raw`\b(?:i['’]m|i am|we['’]re|we are|this is) (?:an? |the )?(?:[\w-]+ ){0,3}?(?:web (?:designer|developer|agency|studio)|wordpress (?:developer|expert)|seo (?:consultant|specialist|expert|agency|company)|(?:digital |social media |email )?marketing (?:agency|consultant|company)|social media manager|(?:real estate |listing |drone |architectural )(?:photographer|videographer)|drone pilot|copywriter|graphic designer|virtual assistant|transaction coordinator|appointment setter|lead (?:generation|gen) (?:company|agency)|funding specialist|software (?:house|company)|listing video company|staging company|ui\/ux designer|ux designer|ui designer|front[- ]end developer|full[- ]stack developer|remote assistant|video editor|conversion(?: rate)?(?: optimi[sz]ation)? (?:consultant|specialist|expert))\b|\b(?:photographer|videographer|drone pilot|editor|web designer|web developer) here\b`;
/** Step 4: aimed at a business, the office or its agents. */
const BIZ_TARGET = String.raw`\b(?:for|to|with|helps?) (?:local |small |busy |independent |top(?:[- ]producing)? |)(?:(?:real estate|small|local) )?(?:agents|realtors|brokers|brokerages|teams|real estate (?:offices|teams|agents|professionals|companies|businesses)|small businesses|local businesses|businesses like yours|offices like yours)\b|\byour (?:agents|listings|brokerage|business|next (?:land |lake |)listing|past clients|sphere|database|calendar|old leads|(?:real estate )?company)\b|\breal estate (?:agents|brokers|brokerages|offices|professionals|teams|businesses|companies|agencies|firms)\b|\bsupports? (?:busy |small |local )?(?:brokers|agents|realtors|brokerages)\b`;
/** Step 4: "Matterport 3D tours for your listings starting at $150." */
const HEADLINE = String.raw`(?:^|(?<=[.!?:|\n])[ \t]*)(?:(?:exclusive|professional|affordable|custom|cinematic|real estate|\d+\+?) )*${OFFER_PRODUCT}[^.!?\n]{0,30}?\b(?:(?:built )?for|to) (?:your (?:listings|agents|brokerage|business)|(?:local |small )?(?:agents|realtors|brokers|brokerages))\b`;
/** Step 4: a sales close or a price list. */
const MONTHLY = String.raw`\$\s?\d[\d,]*(?:\.\d{2})?\s?(?:\/\s?|per |an? )(?:mo|month|year)\b`;
/** Step 4: a sales close. */
const STRONG_CLOSE = String.raw`\$\s?\d[\d,]*(?:\.\d{2})?\s?(?:\/\s?|per |an? )(?:hr|hour|shoot|plan|record|lead|appointment|image|photo|file|post|video|listing|article|week|county)\b|\b(?:starting|start|starts) (?:at|from) \$|\b(?:packages|plans|rates|prices) (?:start(?:ing)? )?(?:at|from) \$|\$\d+ flat\b|\bfree (?:trial|sample|demo|audit|mock-?up|consultation|quote|estimate|install|\d+[- ]day trial)\b|\b\d+[- ]day free trial\b|\btry (?:it|us) free\b|\b(?:a|free|quick|short|\d+[- ]min(?:ute)?) demo\b|(?:^|[.!?,]\s*)(?:interested|need help|want details|open to it)\?|\bcan i (?:send|share|show)(?: you)? (?:some |a few |a quick |our |my )?(?:samples|examples|portfolio|reel|a sample|pricing|rates|a quote|a demo|demo|more info|some info|info)\b|\bbook (?:a|your) (?:call|demo|shoot|free)\b|\breply ["“'‘]?(?:yes|demo|interested)\b|\bopen to a (?:quick )?(?:call|chat)\b|\bworth a (?:quick |short )?(?:call|chat|conversation)\?|\blet me know if you(?:['’]re| are) interested\b|\bdm me\b|\bhire me\b|\b\d{1,2}% (?:off|discount)\b|\brequest a quote\b|\bget a (?:free )?quote\b|\b\d+[- ]?h(?:ou)?r? (?:turnaround|delivery)\b|\bturnaround\b|\bcheck (?:out )?my (?:gig|portfolio|work)\b|\bvolume pricing\b|\bbulk discounts?\b|\bno (?:long[- ]term )?contracts?\b|\b(?:price|rates?|cost) (?:is|are) (?:very )?(?:cheap|low|affordable|reasonable)\b|\bvery cheap\b|\bcheap (?:and fast|monthly)\b|\baffordable (?:rates|prices|pricing|packages)\b|\blow cost\b|\breply (?:for|to) (?:more )?(?:details|info|pricing|a quote)\b|\b(?:results guaranteed|guaranteed results|fast and guaranteed|or your money back|money[- ]back)\b|\bfast delivery\b|\bquick turnaround\b|\bif you(?:['’]re| are) hiring\b|\bkindly share\b|\bmind if i (?:share|send)\b|\bcontact me if you need\b|\bfeel free to contact me\b|\blimited spots\b|\bone[- ]time fee\b|\b(?:featured|premium|sponsored) (?:placement|listing|post)\b|\bwant (?:details|a free)\b`;
const SALES_CLOSE = String.raw`${MONTHLY}|${STRONG_CLOSE}`;

function buildSignals(): Record<PitchSignal, RegExp[]> {
  return {
    vendor: [
      re(
        String.raw`\b(?:i|we)(?:['’]m| am|['’]re| are)(?: (?:a|an|the))? (?:[\w'’-]+[ ,]+){0,4}?${TRADE}\b`,
      ),
      re(
        String.raw`\bi (?:run|own|operate) (?:a |an )?(?:small |boutique |local )?(?:web ?(?:site )?design|web|digital marketing|marketing|branding|seo|creative|web development|review generation|reputation management|lead generation|social media) (?:studio|agency|firm|company|business|shop|service)\b`,
      ),
      re(
        String.raw`\b(?:we|i)(?: are| am|['’]re|['’]m)? (?:offer(?:ing)?|provid(?:e|ing)|deliver(?:ing)?|speciali[sz](?:e|ing) in)\b[^.!?\n]{0,60}?\b${PRODUCT}\b`,
      ),
      re(
        String.raw`\b(?:our|my) (?:[\w-]+ )?(?:web ?(?:site )?design|web|digital|creative|branding|seo|web development|digital marketing|social media marketing) (?:agency|studio|firm|team|packages|services|company)\b|\b(?:our|my) (?:design|marketing) (?:agency|studio)\b`,
      ),
      re(
        String.raw`\bwe (?:build|design|create|make|develop)\b[^.!?\n]{0,40}?\b(?:web ?sites|landing pages|apps)\b|\bi (?:build|design|create|make|develop) (?:[\w-]+ ){0,3}?(?:web ?sites|landing pages)\b`,
      ),
      re(
        String.raw`\b(?:services|work|experience) as an? ${TRADE}\b|\b(?:i|we) speciali[sz]e in (?:building|designing|creating|developing|redesigning)\b|\bwe (?:produce|create|run) (?:[\w-]+ ){0,3}?(?:ad campaigns|listing videos|branding videos)\b`,
      ),
    ],
    service: [
      re(
        String.raw`\bweb ?(?:site )?(?:design|development|redesign|re-design|makeover|maintenance|hosting)\b`,
      ),
      re(
        String.raw`\b(?:landing pages|social media (?:marketing|management)|pay[- ]per[- ]click|ppc|google ads|facebook ads|seo services|lead generation|e-?commerce|mobile apps?|app development|ui\/ux|wordpress|shopify|squarespace|webflow|wix|idx (?:web ?sites?|integration|plugin)|speed optimi[sz]ation|chat ?bots?|ai (?:receptionist|chat|voice|agent|automation)s?|virtual assistants?|remote assistants?|appointment setting|lead gen|all[- ]in[- ]one platform|(?:stunning|modern|beautiful|custom|professional|responsive|high[- ]converting) (?:web ?sites|landing pages)|(?:offshore|dedicated|nearshore) (?:developers?|dev(?:elopment)? teams?|designers?|programmers?)|cinematic (?:listing |property )?videos?|(?:fsbo|expired(?: listing)?|motivated seller|exclusive) leads|web ?site (?:\+|and) hosting|hosting (?:\+|and) maintenance)\b`,
      ),
      re(
        String.raw`\b(?:re-?design|revamp|re-?build|moderni[sz]e|refresh)(?:ing)? (?:of )?${YOUR_SITE}\b|\bwho (?:handles|manages|runs|built|designed|does) ${YOUR_SITE}|\bget (?:a|your) (?:own )?(?:professional |custom |new )?(?:real estate )?(?:web ?site|app)\b`,
      ),
      /\b(?:[Rr]eal [Ee]state|[Vv]irtual|[Ee]xperienced|[Dd]edicated) (?:VA|ISA)s?\b/,
    ],
    critique: [
      // The site itself is what's wrong ("your website looks dated"), not what it shows ("your
      // website says the kitchen is outdated").
      re(
        String.raw`\b${YOUR_SITE}(?: (?:is|looks|seems|feels|appears|could|can|has|isn['’]t|doesn['’]t|loads|came|comes|shows?)|,? (?:and|but) it(?:['’]s| is| looks| seems| loads| isn['’]t| doesn['’]t)) (?!(?:says|said|shows (?:a|the|that)|lists))[^.!?\n]{0,25}?\b(?:in \d+(?:\.\d+)? seconds|outdated|dated|old[- ]school|old[- ]fashioned|clunky|slow|not (?:mobile[- ](?:friendly|ready|responsive|optimi[sz]ed)|responsive|loading properly|optimi[sz]ed|ada[- ]compliant|secure|ranking|doing (?:your brand|you|it|the brand) justice)|(?:mobile|responsive|optimi[sz]ed|ada|ranking|secure)\b|(?:performing|converting|doing|working) (?:much )?better|(?:perform|convert|look|rank) (?:much )?better|(?:a lot of |great |real |so much )?potential|could be better|use (?:some love|a refresh|an update|a redesign|a makeover|improvements?)|deserves (?:better|to look)|missing out|use some (?:updates|work|love|help)|(?:converting|getting) (?:a lot )?more (?:visitors|leads|clients|traffic)|(?:a|an) (?:clear |live |online |mobile )?(?:call to action|chat|booking|lead capture|ssl)|come up|show up|rank|page (?:\d|two|three|four))`,
      ),
      re(
        String.raw`\b(?:found|noticed|spotted|identified|discovered) (?:a few|a couple(?: of)?|several|some|\d+|two|three|four|five) (?:(?:quick|small|minor|technical|major|critical|easy|key)[ ,]+){0,2}(?:issues|problems|errors|opportunities|improvements|mistakes|broken links)\b[^.!?\n]{0,60}?\b(?:web ?site|home ?page|seo|google|traffic|conversions|your business|ranking)\b|\b(?:web ?site|home ?page)\b[^.!?\n]{0,60}?\b(?:found|noticed|spotted|identified) (?:a few|a couple(?: of)?|several|some|\d+|two|three) (?:(?:quick|small|minor|technical|major|critical|easy|key)[ ,]+){0,2}(?:issues|problems|errors|opportunities|improvements)\b|\bbroken links\b`,
      ),
      re(
        String.raw`\b${YOUR_SITE} not (?:mobile[- ]friendly|responsive|secure|optimi[sz]ed)\b|\bno (?:clear )?(?:call to action|lead capture)\b|\bit could be performing (?:much )?better\b|\bthe design looks (?:a bit |a little |really |very )?(?:dated|outdated|old)\b|\b(?:i|we) (?:analy[sz]ed|audited|ran an audit (?:of|on)) ${YOUR_SITE}|\byou(?:['’]re| are) (?:missing out on|losing) (?:potential |valuable |a lot of )?(?:leads|clients|customers|business|traffic)\b`,
      ),
      re(
        String.raw`\b(?:costing|losing) you (?:potential |valuable |a lot of )?(?:leads|clients|customers|business|sales|money|traffic)\b|\bleads are going cold\b|\bcompetitors are (?:getting|outranking|beating)\b`,
      ),
      re(String.raw`\b(?:ada|wcag|accessibility)[- ](?:complian(?:t|ce)|lawsuits?)\b`),
      re(
        String.raw`\byour google (?:business )?(?:profile|listing)\b[^.!?\n]{0,60}?\b(?:only \d+ reviews|missing|not (?:verified|optimi[sz]ed))`,
      ),
      re(
        String.raw`\byour (?:instagram|facebook|social media)\b[^.!?\n]{0,40}?\b(?:hasn['’]t been updated|inactive|outdated)\b|\byour listings deserve better\b`,
      ),
      re(
        String.raw`\bis your google (?:business )?(?:profile|listing)\b[^.!?\n]{0,30}?\b(?:verified|optimi[sz]ed|complete)\b|\bare you happy with ${YOUR_SITE}|\bis ${YOUR_SITE} (?:bringing|getting|generating|converting) (?:you )?(?:enough|many|any)\b|\b(?:getting|bringing in|generating) enough (?:leads|clients|business|traffic)\b|\bare you getting (?:enough |any )?leads from ${YOUR_SITE}|\bsites convert under \d`,
      ),
      re(
        String.raw`\b${YOUR_SITE} has (?:a few|some|several|\d+|many) (?:[\w-]+ )?(?:issues|problems|errors)\b|\b(?:has|have|are) (?:a few|some|several|\d+) (?:(?:quick|small|minor|technical|major|critical)[ ,]+){0,2}(?:issues|problems|errors)\b[^.!?\n]{0,60}?\b(?:affecting|hurting|costing|(?:can|could) be (?:easily )?fixed)`,
      ),
    ],
    fix: [
      re(
        String.raw`${WE_OFFER}(?: help(?: you)?)? (?:fix|sort out|solve|resolve|repair|clean up|update) (?:it|this|that|them|these|those|all (?:of )?(?:it|them|this|these|those|the)|the (?:issues?|problems?|errors?))\b|\b(?:issues?|problems?|errors?) (?:that )?(?:i|we) (?:could|can) (?:easily )?fix\b|\blet['’]s fix (?:that|this|it)\b|\bwe fix (?:it|that|this)\b|\bi fix (?:this|that|these|it) for a living\b|\bi can help with (?:that|this)\b`,
      ),
      re(
        String.raw`${WE_OFFER} (?:make|get) it (?:faster|load faster|better|look better|convert better|rank)\b|(?<!\b(?:you|they|he|she|i|we|someone) )\bcan (?:get|have) (?:it|this|that|them) (?:sorted|fixed|done|working|resolved)\b|${WE_OFFER} set (?:it|this|that) up\b`,
      ),
    ],
    work: [
      re(
        String.raw`${WE_OFFER}(?: help(?: you)?(?: to)?)?(?: (?:audit|review|redesign|update|clean up) and)? (?:re-?design|revamp|re-?build|build|create|design|develop|moderni[sz]e|upgrade|improve|optimi[sz]e|fix|refresh|redo|update|speed up|work on|take care of|handle|manage|make|run|grow|boost|audit)(?: (?:you|for you))? (?:${A_SITE}|${YOUR_ONLINE})\b`,
      ),
      re(
        String.raw`${WE_OFFER} help(?: you)? with ${YOUR_ONLINE}\b|${WE_OFFER}(?: \w+){0,2} work (?:with you )?on ${YOUR_SITE}\b|\blet (?:us|me) (?:build|design|create|redesign|fix|handle|manage|take care of|grow|boost) your (?:(?:dream|new|own) )?(?:web ?site|site|home ?page|online|seo|social|marketing|google|brand)|\bvideo (?:showing|walking (?:you )?through) what (?:i|we)['’]?d (?:change|fix|improve)\b|\bgive ${YOUR_SITE} (?:a|an) (?:(?:fresh|new|modern|complete)[ ,]+)*(?:look|makeover|refresh|facelift|update|upgrade|redesign)\b|\bwant me to (?:handle|manage|take care of|fix|redo|update|run) ${YOUR_ONLINE}\b|\bwhat (?:we|i)['’]d change on ${YOUR_SITE}`,
      ),
      re(
        String.raw`(?:^|[.!?]\s+)(?:need|want) (?:a )?(?:new |better |modern |professional )?(?:web ?site|website redesign|landing page|seo)\?|\bgive (?:it|yours) (?:a|an) (?:(?:fresh|new|modern|complete)[ ,]+)*(?:look|makeover|refresh|facelift|redesign)\b|\b(?:would you like|are you interested in|would you be (?:interested in|open to)|do you (?:need|want)|does your (?:business|company|office|brokerage|team) need|interested in)(?: help with)? (?:a |an |some )?(?:(?:new|better|modern|professional|free) )?(?:web ?site(?: (?:redesign|makeover|refresh|update))?|(?:new|better|modern) site\b(?!\s+(?:survey|plan|visit|work|prep|evaluation|walk|map|tour))|redesign|re-design|site redesign|landing page|(?:web ?)?site makeover|help with (?:your )?(?:web ?site|site|marketing|seo|social media|online presence))\b`,
      ),
      re(
        String.raw`\b(?:i|we)(?:['’]ve| have)? (?:already )?(?:redesigned|re-?designed|mocked up|created|made|built|designed|put together|prepared|recorded|drafted)\b[^.!?\n]{0,40}?\b(?:(?:homepage|website|site|redesign|design) (?:mock-?ups?|concepts?|prototypes?)|loom)\b|\b(?:mock-?ups?|prototypes?|concepts?|video walkthrough|loom|video (?:showing|walking))\b[^.!?\n]{0,30}?\b(?:of|for|on) ${YOUR_SITE}|\b(?:i|we)(?:['’]ve| have)? (?:redesigned|re-?designed|mocked up|rebuilt) ${YOUR_SITE}\b|\b(?:new|fresh) (?:design|version|look|layout) (?:for|of) ${YOUR_SITE}\b`,
      ),
    ],
    ask: [
      re(
        String.raw`\bfree (?:(?:web ?site|site|seo|homepage|landing page|design|redesign|speed|ada|accessibility|marketing|strategy|growth|no[- ]obligation|account|\d+[- ]min(?:ute)?)[ -]+){0,2}(?:audit|mock-?up|demo|proposal|scan|strategy (?:call|session)|trial|sample edit|redesign concept|redesign)s?\b|\bwant a (?:free |quick )?demo\b|\bfree (?:web ?site|site|seo|speed|ada|accessibility|marketing) report\b|\bfree sample(?: pack| list)?\b|\b\d+ minutes on (?:zoom|a call)\?|\b(?:happy|glad) to send (?:you |over )?(?:the |a |my )?(?:free )?(?:report|audit|mock-?up|proposal)\b|\b(?:results guaranteed|guaranteed results)\b|\bor your money back\b`,
      ),
      re(
        String.raw`\b(?:contact|call|email|message) (?:us|me)(?: now| today)? for (?:a |your )?free (?:quote|consultation|estimate)\b|\bwould you like a free (?:quote|consultation|estimate)\b|\bcall (?:us )?now (?:for|to)\b|\bmessage us today\b`,
      ),
      // "Reply YES", but not "please reply yes or no".
      /\b[Rr]eply (?:with |back with )?(?:["“'‘](?:yes|interested|rank|demo)["”'’]|YES\b|INTERESTED\b)(?!["”'’]?\s*(?:\/|or)\s*["“'‘]?no\b)|\b[Rr]eply for (?:pricing|a quote)\b/,
      re(
        String.raw`\breply ["“'‘]?(?:stop|remove|unsubscribe)["”'’]? to (?:unsubscribe|opt[- ]out|stop|be removed)\b|\bclick here to (?:unsubscribe|opt[- ]out)\b|\bunsubscribe (?:here|below)\b|\bif (?:this|it) (?:isn['’]t|is not) (?:relevant|a (?:good )?fit),? (?:just )?(?:reply|ignore)\b`,
      ),
      re(
        String.raw`\bbook (?:a|your) (?:free |quick |short )?(?:demo|strategy (?:call|session)|discovery call)\b|\b(?:can|could|may) (?:i|we) (?:send|send over|show|email|share)(?: you)? (?:a |my |our )?(?:(?:free |quick |short )?(?:audit|mock-?up|proposal|redesign|concept|portfolio|samples|suggestions)|(?:free|quick|short) (?:report|plan|video|demo))\b|\bwant me to send (?:you )?(?:the |a |my )?(?:free )?(?:report|audit|plan|proposal|mock-?up|concept|suggestions)\b|\bmind if i send (?:you )?(?:a few |some )?(?:suggestions|ideas)\b|\bwould you like to see (?:the|my|our|a) (?:concept|mock-?up|redesign|audit|portfolio|demo)\b|\bwould you like me to (?:send (?:you )?(?:a |the )?(?:free )?(?:mock-?up|audit|proposal|redesign|report|concept|plan)|show you|fix|build|redesign|put together)\b`,
      ),
      re(
        String.raw`\b(?:i|we)(?:['’]ll| will|['’]d love to|['’]d like to) send (?:you )?(?:a |the |my |our )?(?:free |short |quick )?(?:proposal|mock-?up|audit|video walkthrough)\b|\b(?:show you|share) (?:a few|some) ideas\b|\bshow you (?:our|my) (?:playbook|portfolio|case stud(?:y|ies))\b|\bhere['’]s (?:my|our) portfolio\b|\bportfolio:\s*https?:|\bdiscuss how (?:we|i) can help\b|\bwould you be (?:interested in|open to) (?:a |an )?(?:quick |free |short )?(?:demo|proposal|mock-?up|audit)\b|\bwould you be open to a (?:quick )?(?:\d+|ten|fifteen|twenty)[- ]?min(?:ute)?\b|\bwould you like (?:more|extra) (?:clients|customers|leads|calls|traffic|visitors|listings)\b|\bwould you like more people to find\b|\bwant to take (?:it|your \w+) to the next level\?|\bwant a free report\?|\bclaim your (?:area|zip(?: code)?|territory|spot|market)\b|\bwhat if ${YOUR_SITE} could\b|\bupcoming (?:web|software|design|development|marketing|app)(?: or \w+)? projects\b|\b(?:reaching out|writing|contacting you)(?: to you)? (?:on behalf of|from) (?:a|an|our|my) (?:[\w-]+ )?(?:web|digital|marketing|design|web development|seo|software|creative|branding)\b[^.!?\n]{0,20}?\b(?:agency|company|team|firm|studio)\b|\breaching out to introduce (?:our|my) (?:agency|company|services|team|studio|firm)\b`,
      ),
      re(
        String.raw`\b(?:our|my) (?:rates|prices|pricing|packages) (?:are|is) (?:very |super )?(?:affordable|competitive|low|reasonable)\b|\b(?:very |super )?affordable (?:packages|pricing plans)\b|\bat (?:a )?very (?:affordable|cheap|low) (?:price|rate|cost)s?\b|\b(?:in|at) (?:a )?cheap (?:price|rate)s?\b|\boffer (?:you )?(?:my|our) services\b|\bgive (?:us |me )?(?:a )?chance to serve\b`,
      ),
      re(
        String.raw`\b\d{1,2}% off (?:this month|your first|the first|today)|\bfirst (?:shoot|month|order|project) \d{1,2}% off\b|\bthis month only\b|\blimited[- ]time offer\b|\bonly \d+ spots? left\b|\bblack friday special\b`,
      ),
      re(
        String.raw`\bno (?:long[- ]term )?contracts?(?: required)?\b[.,!]|\bcancel any ?time\b|\bno set-?up fees?\b|\bmoney[- ]back guarantee\b|\bguaranteed or (?:you don['’]t pay|your money back)\b|\bpay (?:only )?(?:per|for) (?:results|appointment|lead)\b|\bdone[- ]for[- ]you\b|\bon autopilot\b|\bno strings attached\b|\bhourly or fixed(?:[- ]price)? basis\b|\btry (?:it|us) free\b|\bfree for \d+ days\b|\b\d+[- ]day free trial\b|\bhire (?:dedicated|remote|offshore)\b|\bhire our (?:team|developers|designers|agency|services)\b|\bhire a (?:full[- ]time |part[- ]time )?(?:remote|virtual|dedicated) (?:assistant|developer|designer|team)\b|\b(?:build|design|make|do) it for free\b|\bonly pay if you (?:love|like) it\b|\bpay per results?\b`,
      ),
    ],
    results: [
      re(
        String.raw`\b(?:we|i) help (?:[\w-]+ ){0,3}?(?:businesses|companies|brands|realtors|agents|brokers|brokerages|teams|offices|agencies|professionals)\b[^.!?\n]{0,40}?\b(?:get|generate|close|grow|win|rank|compete|stand out|scale|turn|book|attract|capture)\b|\b(?:we|i)(?:['’]ve| have)? (?:helped|worked with|partnered with|served) (?:over |more than )?(?:\d{2,}|\d[\d,]*\+) (?:businesses|companies|brands|realtors|agents|brokers|brokerages|teams|offices|real estate (?:agents|brokers|brokerages|professionals|businesses|companies|firms|offices|teams))\b|\b(?:we|i)(?:['’]ve| have)? (?:redesigned|built|delivered|completed|launched) (?:over |more than )?(?:\d{2,}|\d[\d,]*\+) (?:web ?sites|apps|web projects)\b|\bhow (?:we|i)(?:['’]ve| have) helped\b|\bhelp(?:ed|s)? (?:brokers|agents|brokerages|businesses|realtors|offices|teams) like (?:you|yours)\b|\b(?:agency|studio) (?:that )?(?:partners|works) (?:exclusively )?with (?:real estate )?(?:brokerages|agents|realtors|brokers|teams)\b|\bwe (?:partner|work) (?:exclusively )?with (?:real estate )?(?:brokerages|realtors|brokers)\b`,
      ),
      re(
        String.raw`\b\d+\+?(?:[-–]\d+)? (?:qualified |exclusive |new |buyer |seller |motivated seller )?(?:leads|appointments) (?:per|a|every) (?:month|week)\b|\bbring (?:you )?in more (?:leads|inquiries|clients|business|traffic)\b|\b(?:inquiries|leads|traffic|calls|conversions|sales|bookings) (?:went up|increased|grew|jumped|rose) (?:by )?\d+%|\bturn (?:more )?visitors into\b|\bgrow your (?:instagram|facebook|tiktok|social media)(?: and \w+)? (?:following|followers|audience|presence)\b|\btargeted followers\b`,
      ),
      re(
        String.raw`\b(?:more|extra) (?:leads|clients|calls|traffic|visitors|bookings|inquiries|sales|business) (?:from|through|with|via|off|to) ${YOUR_ONLINE}\b|\b(?:increase|boost|double|grow|improve) (?:your )?(?:conversions|leads|traffic|inquiries|sales|bookings) by \d+%`,
      ),
      re(
        String.raw`\b(?:rank|ranking) (?:higher|#1|number one|on (?:the )?(?:first|1st) page)\b|\bget (?:you )?(?:found|ranked) (?:on|in) google\b|\bget found on google\b|\blocal map pack\b|\bmore people to find you online\b`,
      ),
      re(
        String.raw`\blead[- ](?:generating )?machines?\b|\bturn (?:your |their )?(?:web ?sites?|visitors|traffic) into\b|\b\d+(?:\.\d+)?x more (?:leads|calls|inquiries|traffic|conversions|clients|listings|showings|bookings|reviews|sales)\b|\bconvert \d+(?:\.\d+)?x more\b|\b(?:our|my) clients (?:typically |usually |often )?see\b|\brecent client:|\btake your (?:web ?site|business|brand) to the next level\b|\bhelp (?:you|your (?:business|brokerage|brand)) stand out online\b|\bhelp(?:ing|s)? (?:[\w-]+ ){0,2}?(?:realtors|agents|brokers|brokerages|businesses) (?:stand out|grow|get found|rank) online\b|\bgrow (?:their|your) (?:brands?|business(?:es)?) online\b`,
      ),
      re(
        String.raw`\b(?:help(?: you)?(?: to)?|(?:we|i)(?:['’]ll| will| can| could)(?: help(?: you)?)?) (?:grow|boost|increase|double|triple|scale|improve) your (?:online presence|web presence|(?:web ?site )?traffic|leads|conversions|rankings?|bookings|brand online|business online|online visibility|revenue|star rating|reviews)\b`,
      ),
    ],
    price: [
      re(
        String.raw`\b${NOT_OURS}(?:web ?sites?|web hosting|(?:web ?site|site|homepage|web) redesign|redesign (?:of|for) your|web design|web ?site maintenance|seo|landing pages?|(?:our|my) (?:[\w-]+ )?packages?|(?:our|my) plans? (?:start|from|starting)|ad campaigns|(?:new|modern|custom|professional) sites?)\b${NOT_A_HOMES}{0,80}?${AMOUNT}`,
      ),
      re(
        String.raw`${AMOUNT}${NOT_A_HOMES}{0,30}?\b${NOT_OURS}(?:web ?sites?|web hosting|(?:web ?site|site|homepage|web) redesign)\b|\$\s?\d{1,4}(?:\.\d{2})?\s?(?:\/\s?|per |an? )(?:lead|appointment|photo|image|post|video|edit)\b|\$\s?\d{1,4}(?:\.\d{2})?\s?(?:\/\s?|per |an? )month for (?:hosting|seo)\b|\bone price:?\s?\$|\b(?:we|i) (?:do|build|make|design) (?:them|these|those|one|it|sites|web ?sites) for ${AMOUNT}|\b(?:rates|prices|packages|plans) (?:start|starting) (?:at|from) ${AMOUNT}|\brates?:\s?\$\s?\d{1,3}(?:\.\d{2})?\s?(?:\/\s?|per |an? )(?:hr|hour)\b`,
      ),
    ],
  };
}

/** Someone else's pitch, reported: "is that you?", "seems like a scam". */
const REPORTED = String.raw`\b(?:is (?:this|that|it) (?:really )?(?:you|from you|legit|a scam)|(?:seems|looks|sounds) like (?:a )?scam|did you send (?:this|that|it)|do you know anything about (?:this|it)|(?:does|do) (?:he|she|they|this (?:company|person|guy)) (?:really |actually )?work (?:with|for) (?:you|your office)|(?:is|are) (?:he|she|they|this company) (?:really |actually )?(?:with|from|working for) (?:you|your office)|used your (?:name|logo)|(?:do|does) (?:they|he|she) (?:actually|really) work for you)\b`;
/** ...about someone else: "someone said", "they offered", "I got an email". */
const SOMEONE_ELSE = String.raw`\b(?:someone|(?:a|some) company (?:emailed|called|texted)|claiming|got an email from|somebody|some (?:company|guy|person|agency)|a (?:company|guy|man|woman|caller)|they|this (?:email|text|call|message)|(?:an|the|this) (?:email|text|call|message) (?:from|saying|claiming)|i got an? (?:email|text|call|message))\b`;

type Patterns = {
  signals: Record<PitchSignal, RegExp[]>;
  quoted: RegExp;
  leadIntent: RegExp;
  vendorPhrases: RegExp;
  vendorTarget: RegExp;
  vendorVoice: RegExp;
  vendorClose: RegExp;
  offer: RegExp;
  help: RegExp;
  headline: RegExp;
  strongClose: RegExp;
  ident: RegExp;
  bizTarget: RegExp;
  salesClose: RegExp;
  siteTopic: RegExp;
  sellerVoice: RegExp;
  close: RegExp;
  softClose: RegExp;
  reported: RegExp;
  someoneElse: RegExp;
};

let built: Patterns | null = null;

function patterns(): Patterns {
  return (built ??= {
    signals: buildSignals(),
    quoted: new RegExp(QUOTED, "g"),
    leadIntent: re(LEAD_INTENT),
    vendorPhrases: new RegExp(VENDOR_PHRASES, "gi"),
    vendorTarget: re(VENDOR_TARGET),
    vendorVoice: re(VENDOR_VOICE),
    vendorClose: re(VENDOR_CLOSE),
    offer: re(OFFER_CLAUSE),
    help: re(HELP_CLAUSE),
    headline: re(HEADLINE),
    strongClose: re(STRONG_CLOSE),
    ident: re(IDENT),
    bizTarget: re(BIZ_TARGET),
    salesClose: re(SALES_CLOSE),
    siteTopic: re(SITE_TOPIC),
    sellerVoice: re(SELLER_VOICE),
    close: re(CLOSE),
    softClose: re(SOFT_CLOSE),
    reported: re(REPORTED),
    someoneElse: re(SOMEONE_ELSE),
  });
}

/** The explicit signals found in `text` (step 3). */
export function pitchSignals(text: string): PitchSignal[] {
  const { signals } = patterns();
  return (Object.keys(signals) as PitchSignal[]).filter((signal) =>
    signals[signal].some((pattern) => pattern.test(text)),
  );
}

/** Step 3's rule. */
function explicitPitch(found: PitchSignal[]): boolean {
  const counted = found.filter((signal) => signal !== "fix");
  return (
    (counted.length >= 2 && counted.some((signal) => OFFERS.has(signal))) ||
    (found.includes("critique") && found.includes("fix"))
  );
}

/**
 * A web-design, agency or other cold sales pitch to the office (see above). Callers apply it
 * only to senders who aren't customers.
 */
export function isSolicitationPitch(text: string | null | undefined): boolean {
  if (!text) return false;
  const p = patterns();
  const own = text.replace(p.quoted, " ");
  const found = pitchSignals(own);
  // Someone else's pitch, asked about, unless the message makes its own offer.
  if (
    p.reported.test(own) &&
    p.someoneElse.test(own) &&
    !found.includes("work") &&
    !found.includes("fix")
  )
    return false;
  const vendorPitch = () =>
    ((p.vendorTarget.test(own) && p.vendorVoice.test(own) && p.vendorClose.test(own)) ||
      ((p.offer.test(own) || p.ident.test(own)) &&
        (p.bizTarget.test(own) || p.salesClose.test(own))) ||
      (p.help.test(own) &&
        (p.salesClose.test(own) || found.includes("critique") || found.includes("ask"))) ||
      (p.headline.test(own) && p.salesClose.test(own))) &&
    !p.leadIntent.test(own.replace(p.vendorPhrases, " "));
  if (p.leadIntent.test(own)) return vendorPitch();
  if (explicitPitch(found) || vendorPitch()) return true;
  if (!p.siteTopic.test(own)) return false;
  const critique = found.includes("critique");
  return (
    p.sellerVoice.test(own) ||
    COMPANY_NAME.test(own) ||
    (p.offer.test(own) && (critique || p.strongClose.test(own) || p.close.test(own))) ||
    ((p.ident.test(own) || found.includes("vendor")) &&
      (p.strongClose.test(own) || (critique && (p.close.test(own) || p.softClose.test(own))))) ||
    (p.close.test(own) &&
      found.some((signal) => signal === "critique" || signal === "service" || signal === "vendor"))
  );
}
