import { describe, expect, it } from "vitest";
import {
  countLinks,
  formSignals,
  isSeoPitch,
  isSolicitationPitch,
  MIN_FILL_MS,
  parseSpamReasons,
  pitchSignals,
  SPAM_REASON_LABELS,
  type SpamReason,
} from "./spam";

describe("form signals", () => {
  const min = MIN_FILL_MS.message;

  it("passes a person: honeypot empty, form open a while", () => {
    expect(formSignals({ honeypot: "", elapsedMs: 8_400, minMs: min })).toEqual([]);
    expect(formSignals({ honeypot: undefined, elapsedMs: min, minMs: min })).toEqual([]);
  });

  it("flags the honeypot, a form sent too fast, and one sent with no valid timer token", () => {
    expect(formSignals({ honeypot: "https://spam.example", elapsedMs: 9_000, minMs: min })).toEqual(
      ["honeypot"],
    );
    expect(formSignals({ honeypot: "", elapsedMs: 400, minMs: min })).toEqual(["too-fast"]);
    expect(formSignals({ honeypot: "", elapsedMs: null, minMs: min })).toEqual(["no-timer"]);
    expect(formSignals({ honeypot: "x", elapsedMs: 10, minMs: min })).toEqual([
      "honeypot",
      "too-fast",
    ]);
  });

  it("reads stored reasons back, ignoring anything unknown", () => {
    expect(parseSpamReasons("honeypot,seo-pitch,bogus")).toEqual(["honeypot", "seo-pitch"]);
    expect(parseSpamReasons(undefined)).toEqual([]);
    const all = "honeypot,too-fast,no-timer,reused-timer,seo-pitch";
    expect(parseSpamReasons(all)).toHaveLength(5);
    for (const r of parseSpamReasons(all)) {
      expect(SPAM_REASON_LABELS[r]).toBeTruthy();
    }
  });

  it("reads and labels the pitch and Turnstile reasons too", () => {
    const added: SpamReason[] = [
      "pitch",
      "turnstile-missing",
      "turnstile-failed",
      "turnstile-error",
    ];
    expect(parseSpamReasons(added.join(","))).toEqual(added);
    for (const r of added) expect(SPAM_REASON_LABELS[r]).toBeTruthy();
    expect(new Set(Object.values(SPAM_REASON_LABELS)).size).toBe(
      Object.keys(SPAM_REASON_LABELS).length,
    );
  });
});

describe("the SEO-pitch filter", () => {
  // Shaped like the pitches the office received through the site's forms.
  const pitches = [
    "Hi, I was looking at your website and noticed it isn't showing up in Google's index for searches like 'homes for sale in Royston'. We can improve your search visibility and get you on the first page of Google. Free audit: https://rank-boost.example/audit",
    "Hello team, your site has great listings but weak SEO. Book a call: www.seo-pros.example",
    "Your website is not indexed on Google yet. Our SEO experts can fix that this week.",
    "We build high-authority backlinks that grow organic traffic for real estate brokers. Pricing at https://links.example",
    "Quick question — would you like more search engine visibility? See http://example.com/offer",
  ];

  it("flags SEO pitches: an SEO phrase with a link, or two SEO phrases", () => {
    for (const text of pitches) expect(isSeoPitch(text), text).toBe(true);
  });

  it("leaves buyers' and sellers' messages alone", () => {
    for (const text of [
      "Is this home still available? https://www.zillow.com/homedetails/123",
      "We'd like to see it Saturday morning. We're moving from Atlanta.",
      "How long do homes take to sell in Hart County? Will mine show up on Zillow and Google?",
      "Do you do digital marketing for your listings?",
      "Hi, this is Seo-yeon Park. Is the lake lot still for sale? https://www.adamsrealty.example/homes/1",
      "Here are the three I liked: https://a.example/1 https://a.example/2 https://a.example/3",
      "",
      null,
    ]) {
      expect(isSeoPitch(text), String(text)).toBe(false);
    }
  });

  it("counts web links, not email addresses", () => {
    expect(countLinks("see https://a.example and www.b.example/x, or mail me@c.example")).toBe(2);
  });
});

describe("the sales-pitch filter (web design, agencies, cold outreach)", () => {
  // Shaped like the pitches brokerages get through their contact forms.
  const pitches = [
    "Hi, I was checking out your website and noticed it could use a refresh. We're a web design agency specializing in real estate websites. We'd love to give you a free mockup. Reply 'yes' if interested.",
    "Hello, I came across your site and found a few issues: it's not mobile friendly and loads slowly. I can redesign your website for $499. Let me know.",
    "Are you looking for a new website? We build modern, responsive websites starting at $299. Check out our portfolio: https://studio.example",
    "Hi there, We are a digital agency offering Web Design & Development, Social Media Marketing and PPC. Would you be interested in a quick demo?",
    "I'm a freelance web developer with 8 years of experience. I'd love to help you redesign your site. Can we schedule a 15-minute call?",
    "We help real estate agents get 10-20 qualified leads per month. Interested? Reply YES.",
    "Your website is losing leads every day. Our AI chatbot answers every visitor 24/7. Free demo this week.",
    "Hi, I'm Mark from BrightPixel. We've helped 200+ realtors grow their business with stunning websites.",
    "Need a virtual assistant? Our VAs handle cold calling, CRM updates and appointment setting for brokers. If this isn't relevant, just reply STOP.",
    "Your website looks outdated. We can build you a modern site for just $399, one-time fee.",
    "We noticed your website isn't mobile-friendly. Our team can fix that in a week.",
    "Hello! Does your business need a new website? We design WordPress and Shopify sites for small businesses.",
    "Good day, I'm reaching out on behalf of a web development company. We offer custom web development, app development and UI/UX design.",
    "Hey! Quick question: would you be open to a website redesign? I put together a free homepage mockup for Adams Realty.",
    "Our team builds high-converting landing pages for real estate brokerages. Packages start at $750. Unsubscribe here.",
    "I analyzed your website and you're missing out on potential clients. My agency can boost your online presence. https://agency.example",
    "We are a leading digital marketing agency. We help brokerages like yours generate more qualified leads with Google Ads, Facebook ads and retargeting.",
    "Website Redesign | Web Development | Landing Pages | Social Media Management — affordable packages for realtors.",
    "Hi, I'm Priya, a UI designer. I redesigned your homepage as a concept (just for fun). Would you like to see the concept?",
    "Hi, I am a web developer and I would like to work with you on your website. Thanks.",
    "Would you like a new website? We do them for $799 flat, hosting included for the first year.",
    "Is your website ADA compliant? Many real estate sites are getting hit with accessibility lawsuits. We can audit and fix your site for a one-time fee.",
    "I just visited your site and it's not loading properly on mobile. I'm a developer and can get this sorted in a day or two.",
    "Hello, Are you happy with your current website? We can make it better. Contact us for free consultation.",
    "Sir, I see your website not mobile friendly. I can fix in cheap rate. Reply me. We are provide best quality website design and development service in cheap price.",
    "Hello,\n\nI am a professional web developer and designer. I have checked your website and found some issues:\n1. Website is not mobile responsive\n2. Slow loading speed\n\nI can fix all these issues at a reasonable price.",
    "Hi, when I search 'real estate Hartwell GA' your website doesn't come up at all. I help local businesses rank higher. Can I send you a quick plan?",
    "Never miss a call again. Our AI receptionist answers your phone 24/7, books showings, and qualifies buyers. Try it free for 14 days.",
    "Hey team! We've worked with 300+ real estate agents to grow their brands online. I'd love to show you our playbook.",
    "Black Friday special: complete real estate website $399 (normally $1,499). Includes IDX, hosting and 1 year support. Only 5 spots left!",
  ];

  it("flags them", () => {
    for (const text of pitches) expect(isSolicitationPitch(text), text).toBe(true);
  });

  // What buyers and sellers actually write, including the words pitches use.
  const people = [
    "We are remodeling the kitchen after closing. Would the seller credit us for the old cabinets?",
    "We'd like a custom home design on this lot. Can we build a 4 bedroom house here?",
    "Hi, I saw your listing on your website for 123 Oak St. Is it still available? Can we schedule a showing?",
    "Does the floor plan redesign include the upstairs bonus room?",
    "Your website is great! How often are the listings updated?",
    "Is your website down? The map wouldn't load for me last night.",
    "Your website's map isn't loading on my phone, FYI. Is 45 Lake Rd still available?",
    "We are building a new home and need to sell ours first. Can you give us a free market analysis?",
    "I'm a web developer relocating from Atlanta. I came across your website and love the farm on Hwy 17. Would you be open to a call?",
    "We're relocating; I work in software development and my wife is a UX designer. Looking for 3 bed near Hartwell under $400k.",
    "Is the HOA $150 a month? I run a small web design business from home, so I need a home office.",
    "We are a marketing agency looking for commercial office space in Commerce. Would you be interested in showing us a few buildings?",
    "I work for a digital marketing agency in Atlanta and we're moving. Let me know if you're interested in helping us find a home.",
    "Can I get a free quote on what my house is worth? We want to list in the spring.",
    "We would like to build a home on this site. Has the land been perc tested?",
    "We'd like to make an offer for only $250,000. Can you present it this week?",
    "Hope this message finds you well. I'm reaching out to see if the lake lot is still for sale.",
    "Do you offer virtual tours? I'm out of state and can't visit until March.",
    "Can we opt out of the HOA? Also, is there a boat landing nearby?",
    "Do you need a pre-approval letter before a showing? I'm a mortgage broker myself.",
    "Do you do digital marketing for your listings? We want maximum exposure for our farm.",
    "We are selling our house. Do you use professional photography and social media advertising for listings?",
    "I'm a graphic designer and my husband is a web designer; we both work remotely. Is the internet fast out there?",
    "We just built a new site plan for the barn. Does the seller have a survey?",
    "Hi, I'm an app developer moving to Lavonia. Are there any homes with a detached studio?",
    "We'd like to see the home Saturday. We're moving from Atlanta for my new job at a marketing firm.",
    "Please reply yes or no: is the property still available?",
    "What are your rates for selling a home? Do you charge a flat fee?",
    "We noticed the listing photos on your website show a dock. Does it convey with the house?",
    "Our team of three is relocating and needs a rental near Commerce. Could you help?",
    "Is the house mobile-friendly for a wheelchair? My father uses one.",
    "We want to grow our family here. How are the schools near Hartwell?",
    // Prices that are a home's, a lot's, a rent or an HOA's.
    "We came across your website and saw the 3-acre lot on Hwy 17 listed at $45,000. Is it still available?",
    "Do you have any rentals starting at $1,200 a month near Commerce? Two adults, one small dog.",
    "We'd like to make an offer at $65,000 for the lot. Our team can close in 2 weeks.",
    "We'd like to build a site-built home on the lot, not a modular. It's listed at $35,000.",
    "I would like to fix a site visit for the plot listed at $45,000. I am in Atlanta this weekend.",
    "Can we opt out of the HOA? The listing shows dues at $600 a year and we don't need the pool.",
    "I clicked one of your Facebook ads and the landing page said lots starting at $29,900. Which lots are those?",
    "Do you charge a one-time fee or a percentage? Another broker said they'd list our land for $2,995.",
    // People who work in the trade.
    "My husband and I are relocating from Denver. He's a front-end developer at Shopify and I'm a UX designer, both remote.",
    "I manage Google Ads and landing pages for a marketing agency in Atlanta. We're looking for weekend lake property.",
    "I'm a freelance web designer. I build websites for small businesses, so I work from home. Is fiber available at the Hartwell listing?",
    "We're a small web design studio looking for a storefront to lease. Do you handle commercial rentals? Our team can sign a 3-year lease.",
    "I'm a virtual assistant for Dr. Patel. He'd like to tour 45 Lake Rd on Friday. Our team can be flexible on time.",
    // Telling the office its site is broken.
    "Your website looks really outdated on my phone. I'm a web designer myself, just letting you know. Is 9 Elm still available?",
    "Your website is not responsive on my phone and you're losing customers because of it. I gave up and called instead.",
    "Did you redesign your website? Since the update the map won't load on my iPad and your site is not responsive.",
    "We noticed your website still shows 45 Lake Rd as active. It sold in May, so your site is outdated.",
    "I got an email from someone saying they could redesign your website for $499. Is that you? Seems like a scam.",
    // Sellers asking how they'll be marketed, and agents asking to join.
    "How will you market my house? Do you do Facebook ads and social media marketing, and does each listing get its own landing page?",
    "I'm a licensed agent with 6 years in Athens looking to switch brokerages. Do you provide leads? I do my own social media marketing and Facebook ads.",
    "I'm a licensed agent with 8 years in Gwinnett; I've helped over 150 clients buy and sell. I'd love to join Adams Realty and help grow your business in Hart County.",
    "We're a small builder. We'd like to develop a site in Hartwell for 12 homes. You can see our recent projects on our Facebook page.",
    // Unsubscribe and opt-out requests.
    "Please unsubscribe me from your email marketing. I bought a house last year and no longer need listing alerts.",
    "Your agents keep cold calling me about selling my house. I reply STOP to the texts and they keep coming. Please opt me out.",
    "If this isn't for you, could you pass it to the listing agent? We want to make an offer for $38,000 on the lot.",
    "",
    null,
  ];

  it("leaves buyers' and sellers' messages alone", () => {
    for (const text of people) expect(isSolicitationPitch(text), String(text)).toBe(false);
  });

  it("needs two signals, one of them an offer, or a critique with a fix", () => {
    // Who is writing, or what's wrong with the site, alone or together, is no pitch.
    expect(pitchSignals("I work in web design.")).toEqual(["service"]);
    expect(isSolicitationPitch("I work in web design.")).toBe(false);
    expect(pitchSignals("Your website looks outdated, honestly.")).toEqual(["critique"]);
    expect(isSolicitationPitch("Your website looks outdated, honestly.")).toBe(false);
    expect(pitchSignals("Your website looks outdated. I'm a web designer.")).toEqual([
      "vendor",
      "critique",
    ]);
    expect(isSolicitationPitch("Your website looks outdated. I'm a web designer.")).toBe(false);
    // An offer with another signal is.
    expect(pitchSignals("Your website looks outdated. Reply YES for a free mockup.")).toEqual([
      "critique",
      "ask",
    ]);
    expect(isSolicitationPitch("Your website looks outdated. Reply YES for a free mockup.")).toBe(
      true,
    );
    expect(isSolicitationPitch("I'm a web designer. I'd love to redesign your website.")).toBe(
      true,
    );
    // So is a critique with a fix.
    expect(pitchSignals("Your website isn't mobile-friendly. We can fix that.")).toEqual([
      "critique",
      "fix",
    ]);
    expect(isSolicitationPitch("Your website isn't mobile-friendly. We can fix that.")).toBe(true);
    // One offer alone isn't enough.
    expect(isSolicitationPitch("Hi, do you need help with your website?")).toBe(false);
  });

  it("doesn't count a message reporting a pitch", () => {
    const pitch = "Someone said they could redesign your website for $499 and reply YES.";
    expect(isSolicitationPitch(pitch)).toBe(true);
    expect(isSolicitationPitch(`${pitch} Is that you?`)).toBe(false);
    expect(isSolicitationPitch(`${pitch} Seems like a scam.`)).toBe(false);
    // A pitch saying it's no scam is still one.
    expect(isSolicitationPitch(`${pitch} This is not a scam.`)).toBe(true);
  });

  it("tells a pitch's price from a home's", () => {
    const service = "Our web design packages";
    expect(isSolicitationPitch(`${service} start at $499.`)).toBe(true);
    expect(isSolicitationPitch(`${service}: a new site for just $1,200.`)).toBe(true);
    for (const price of ["$250,000", "$250k", "$1.2M", "$325,500", "$12,500"]) {
      expect(isSolicitationPitch(`I do web design. Could we offer ${price} for it?`), price).toBe(
        false,
      );
      expect(isSolicitationPitch(`I'm a web designer. Is the site still ${price}?`), price).toBe(
        false,
      );
    }
    // A rent or an HOA's dues beside the trade's words.
    expect(isSolicitationPitch("I run a web design business. Is the HOA $150 a month?")).toBe(
      false,
    );
  });

  it("reads a message in layers", () => {
    // A quoted pitch is the sender's report, not their pitch.
    const quoted = "we can redesign your website for $499, reply YES";
    expect(isSolicitationPitch(`${quoted[0].toUpperCase()}${quoted.slice(1)}.`)).toBe(true);
    expect(
      isSolicitationPitch(`I got an email saying "${quoted}". Is that from your office?`),
    ).toBe(false);
    // A message about a home is a lead, whoever wrote it.
    expect(
      isSolicitationPitch(
        "I'm a web designer and we'd love to see the house on Elm Street. We're pre-approved.",
      ),
    ).toBe(false);
    // Unless it's a vendor's pitch to the office as a business, its words about the office's
    // business set aside ("books showings").
    expect(
      isSolicitationPitch(
        "We help brokerages fill their calendars. Our platform books showings for your agents. Free 14-day trial, interested?",
      ),
    ).toBe(true);
    expect(isSolicitationPitch("Our platform helps your agents. Free trial?")).toBe(true);
    // Talk about the office's site in a seller's voice, not a visitor's.
    expect(
      isSolicitationPitch(
        "Quick question about your website. I'd love to help you get more traffic.",
      ),
    ).toBe(true);
    expect(
      isSolicitationPitch("Quick question about your website: where do I find the sold homes?"),
    ).toBe(false);
    expect(isSolicitationPitch("Your homepage is slow on my phone. How do I fix this?")).toBe(
      false,
    );
    // A question isn't a seller's voice ("Could we offer…?"), nor is "showing up" a showing.
    expect(isSolicitationPitch("I do web design. Could we offer $1,200 for the lot?")).toBe(false);
    expect(
      isSolicitationPitch(
        "Your website isn't showing up on Google. We're a digital agency: website redesign from $299.",
      ),
    ).toBe(true);
  });

  it("stays quick on a long message", () => {
    for (const seed of [
      "your website ",
      "we can ",
      "a new , , , ",
      "$1 ",
      "I'm a ",
      "we build ",
      "\n",
    ]) {
      const text = seed.repeat(5_000 / seed.length);
      const started = performance.now();
      isSolicitationPitch(text);
      expect(performance.now() - started, seed).toBeLessThan(250);
    }
  });
});
