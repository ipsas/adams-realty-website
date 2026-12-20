import { isCorridorSlug } from "@/config/corridor";
import { urlClass } from "./url-class";

/**
 * Counts search and AI crawlers' requests in server logs, by kind of page and status, for the
 * weekly Web SEO report (`npm run seo:crawlers`, scripts/parse-crawler-logs.ts). Pure.
 *
 * Reads JSON logs (one object per line, or one array: `vercel logs requests --json`, Vercel's
 * log drains and dashboard exports, and the usual access-log field names) and the Common and
 * Combined Log Formats; a file may mix them. Common logs carry no user agent, so their lines count as read but never as a crawler.
 *
 * Crawlers are known by user agent only, which anyone can copy: these are claimed visits
 * (src/lib/crawler-verify.ts is what proves one). No IP address or query string is kept.
 */

export const CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "PerplexityBot",
  "Perplexity-User",
  "ClaudeBot",
  "Applebot",
  "DuckAssistBot",
] as const;
export type Crawler = (typeof CRAWLERS)[number];

export const CRAWLED_CLASSES = [
  "home",
  "hub",
  "facet_feature",
  "facet_school",
  "listing",
  "seller",
  "guide",
  "search",
  "sitemap",
  "robots",
  "other",
] as const;
export type CrawledClass = (typeof CRAWLED_CLASSES)[number];

export const STATUS_CLASSES = ["2xx", "3xx", "4xx", "5xx"] as const;
export type StatusClass = (typeof STATUS_CLASSES)[number];

/** What a crawler gets when the site or its host turns it away. */
const BLOCKED: readonly number[] = [403, 429];

export type LogEntry = {
  path: string;
  status: number;
  userAgent: string | null;
  /** Milliseconds since 1970, when the log says. */
  time: number | null;
  /** Vercel logs one request several times (proxy, function, static), under one ID. */
  requestId: string | null;
};

type Counts = { hits: number; blocked: number; statuses: Record<StatusClass, number> };

export type CrawlerReport = {
  /** Lines (or array items) that were a request, whoever made it. */
  requests: number;
  /** Non-empty lines that weren't: console output, or a format this doesn't read. */
  skipped: number;
  /** The first and last crawler request (ISO), null when the log has no times. */
  from: string | null;
  to: string | null;
  /** Every crawler, in `CRAWLERS` order, so one that never came shows as 0. */
  crawlers: ({ crawler: Crawler; classes: ({ urlClass: CrawledClass } & Counts)[] } & Counts)[];
  /** Each address a crawler was refused (403 or 429), the most refused first. */
  blocked: {
    crawler: Crawler;
    status: number;
    urlClass: CrawledClass;
    path: string;
    hits: number;
  }[];
};

const CRAWLER_RES = CRAWLERS.map(
  (name) => [name, new RegExp(`(?<![\\w-])${name}(?![a-z])`, "i")] as const,
);

/** The crawler a user agent names ("Googlebot-Image" is Googlebot), if it is one we follow. */
export function crawlerOf(userAgent: string | null | undefined): Crawler | null {
  if (!userAgent) return null;
  return CRAWLER_RES.find(([, re]) => re.test(userAgent))?.[0] ?? null;
}

/** The report's URL classes: the corridor's guides are hubs; the other guides are guides. */
export function crawledClass(path: string): CrawledClass {
  const c = urlClass(path);
  if (c === "hub") {
    const slug = path.replace(/[?#].*$/, "").split("/")[2];
    return slug && !isCorridorSlug(slug) ? "guide" : "hub";
  }
  return (CRAWLED_CLASSES as readonly string[]).includes(c) ? (c as CrawledClass) : "other";
}

/** "/homes?q=x", or a full address, → its path alone; null for neither. */
function pathOf(target: string): string | null {
  if (/^https?:\/\//i.test(target)) return URL.canParse(target) ? new URL(target).pathname : null;
  return target.startsWith("/") ? target.replace(/[?#].*$/, "") : null;
}

/** A JSON log's path, which Vercel's dashboard export writes with the host ("example.com/sell"). */
function jsonPathOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return pathOf(/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/|$)/i.test(value) ? `https://${value}` : value);
}

function statusOf(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 100 && n <= 599 ? n : null;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null;

/** Vercel's own request record first: the entry around it may describe a rewrite. */
const NESTED = ["proxy", "request", "httpRequest", "http", "req", "response", "res"];
const FIELDS = {
  path: ["path", "requestPath", "request_path", "requestUrl", "request_uri", "uri", "url"],
  status: ["statusCode", "httpStatus", "responseStatusCode", "status_code", "status"],
  userAgent: [
    "userAgent",
    "clientUserAgent",
    "requestUserAgent",
    "user_agent",
    "http_user_agent",
    "user-agent",
    "ua",
  ],
  time: ["timestamp", "timestampInMs", "TimeUTC", "time", "ts", "@timestamp"],
} as const;

/** The first of `names` that `read` accepts, in the request record, then the entry itself. */
function field<T>(entry: Json, names: readonly string[], read: (v: unknown) => T | null): T | null {
  const scopes = NESTED.flatMap((k) => (isObject(entry[k]) ? [entry[k]] : []))
    .flatMap((s) => (isObject(s.headers) ? [s, s.headers] : [s]))
    .concat(entry);
  for (const scope of scopes) {
    for (const name of names) {
      const value = scope[name];
      // Vercel gives the user agent as a list of one.
      const found = read(Array.isArray(value) ? value[0] : value);
      if (found !== null) return found;
    }
  }
  return null;
}

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

function timeOf(value: unknown): number | null {
  if (typeof value === "number") return value < 1e11 ? value * 1000 : value; // seconds or ms
  if (typeof value !== "string") return null;
  if (/^\d{10,13}$/.test(value)) return timeOf(Number(value));
  // "19/Dec/2026:10:30:00 +0000"
  const clf = /^(\d{2})\/(\w{3})\/(\d{4}):(\d{2}:\d{2}:\d{2}) ([+-]\d{4})$/.exec(value);
  const ms = Date.parse(clf ? `${clf[1]} ${clf[2]} ${clf[3]} ${clf[4]} ${clf[5]}` : value);
  return Number.isNaN(ms) ? null : ms;
}

function fromJson(entry: unknown): LogEntry | null {
  if (!isObject(entry)) return null;
  const path = field(entry, FIELDS.path, jsonPathOf);
  const status = field(entry, FIELDS.status, statusOf);
  // The Vercel CLI wraps each record: {"type":"request","data":{…}}.
  if (path === null || status === null) return fromJson(entry.data);
  return {
    path,
    status,
    userAgent: field(entry, FIELDS.userAgent, text),
    time: field(entry, FIELDS.time, timeOf),
    requestId: text(entry.requestId),
  };
}

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"`;
/** Common: … [time] "GET /path HTTP/1.1" 200 1234; Combined adds "referrer" "user agent". */
const ACCESS_RE = new RegExp(
  String.raw`^[^\[]*\[([^\]]+)\] ${QUOTED} (\d{3}) \S+(?: ${QUOTED} ${QUOTED})?`,
);

/** One log line as a request, or null when it isn't one. */
export function parseLogLine(line: string): LogEntry | null {
  const trimmed = line.trim();
  if (trimmed.startsWith("{")) {
    try {
      return fromJson(JSON.parse(trimmed.replace(/,$/, "")));
    } catch {
      return null;
    }
  }
  const m = ACCESS_RE.exec(trimmed);
  const path = m && pathOf(m[2].split(" ")[1] ?? "");
  const status = m && statusOf(m[3]);
  if (!m || !path || !status) return null;
  return { path, status, userAgent: m[5] ?? null, time: timeOf(m[1]), requestId: null };
}

/** A whole log, as its requests and the number of lines that weren't one. */
export function parseLog(log: string): { entries: LogEntry[]; skipped: number } {
  const body = log.replace(/^\uFEFF/, "").trim();
  let rows: (LogEntry | null)[] | null = null;
  if (body.startsWith("[")) {
    try {
      const list: unknown = JSON.parse(body);
      if (Array.isArray(list)) rows = list.map(fromJson);
    } catch {
      // Not one JSON array: read it line by line.
    }
  }
  rows ??= body.split(/\r?\n/).flatMap((line) => (line.trim() ? [parseLogLine(line)] : []));
  const entries = rows.filter((r) => r !== null);
  return { entries, skipped: rows.length - entries.length };
}

const noCounts = (): Counts => ({
  hits: 0,
  blocked: 0,
  statuses: { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 },
});

function count(counts: Counts, status: number) {
  counts.hits++;
  if (BLOCKED.includes(status)) counts.blocked++;
  const key = `${Math.floor(status / 100)}xx` as StatusClass;
  if (key in counts.statuses) counts.statuses[key]++;
}

/** The report on one or more logs. */
export function crawlerReport(logs: readonly string[]): CrawlerReport {
  const totals = new Map(CRAWLERS.map((c) => [c, noCounts()]));
  const classes = new Map<string, Counts>();
  const blocked = new Map<string, CrawlerReport["blocked"][number]>();
  const seen = new Set<string>();
  let requests = 0;
  let skipped = 0;
  let first = Infinity;
  let last = -Infinity;

  for (const log of logs) {
    const parsed = parseLog(log);
    skipped += parsed.skipped;
    for (const entry of parsed.entries) {
      if (entry.requestId) {
        if (seen.has(entry.requestId)) continue;
        seen.add(entry.requestId);
      }
      requests++;
      const crawler = crawlerOf(entry.userAgent);
      if (!crawler) continue;
      const cls = crawledClass(entry.path);
      const key = `${crawler} ${cls}`;
      if (!classes.has(key)) classes.set(key, noCounts());
      count(totals.get(crawler)!, entry.status);
      count(classes.get(key)!, entry.status);
      if (BLOCKED.includes(entry.status)) {
        const at = `${crawler} ${entry.status} ${entry.path}`;
        const row = blocked.get(at) ?? {
          crawler,
          status: entry.status,
          urlClass: cls,
          path: entry.path,
          hits: 0,
        };
        row.hits++;
        blocked.set(at, row);
      }
      if (entry.time !== null) {
        first = Math.min(first, entry.time);
        last = Math.max(last, entry.time);
      }
    }
  }

  const iso = (ms: number) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
  return {
    requests,
    skipped,
    from: iso(first),
    to: iso(last),
    crawlers: CRAWLERS.map((crawler) => ({
      crawler,
      ...totals.get(crawler)!,
      classes: CRAWLED_CLASSES.flatMap((c) => {
        const counts = classes.get(`${crawler} ${c}`);
        return counts ? [{ urlClass: c, ...counts }] : [];
      }),
    })),
    blocked: [...blocked.values()].sort((a, b) => b.hits - a.hits || a.path.localeCompare(b.path)),
  };
}

/** Refused addresses the Markdown report lists; the JSON has all of them. */
const BLOCKED_SHOWN = 25;

/** A path as a table cell: crawlers ask for anything, so nothing in it may end the cell. */
const cell = (path: string) => `\`${path.slice(0, 120).replace(/[`|\s]/g, "_")}\``;

/** The report as Markdown, to paste into the weekly update. */
export function reportMarkdown(r: CrawlerReport): string {
  const period = r.from && r.to ? ` (${r.from.slice(0, 10)} to ${r.to.slice(0, 10)})` : "";
  const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  const numbers = (c: Counts) => [c.hits, ...STATUS_CLASSES.map((s) => c.statuses[s]), c.blocked];
  const out = [
    `# Crawler report${period}`,
    "",
    `${r.requests} requests read, ${r.skipped} other lines skipped. Crawlers are counted by the name in their user agent, which isn't verified.`,
    "",
    row(["Crawler", "URL class", "Hits", ...STATUS_CLASSES, "Blocked (403/429)"]),
    row(["---", "---", ...Array<string>(STATUS_CLASSES.length + 2).fill("---:")]),
  ];
  for (const c of r.crawlers) {
    out.push(row([`**${c.crawler}**`, "all", ...numbers(c)]));
    for (const u of c.classes) out.push(row([c.crawler, u.urlClass, ...numbers(u)]));
  }
  out.push("", "## Blocked crawler requests", "");
  if (!r.blocked.length) {
    out.push("None.");
  } else {
    out.push(
      row(["Crawler", "Status", "URL class", "Path", "Hits"]),
      row(["---", "---:", "---", "---", "---:"]),
      ...r.blocked
        .slice(0, BLOCKED_SHOWN)
        .map((b) => row([b.crawler, b.status, b.urlClass, cell(b.path), b.hits])),
    );
    const more = r.blocked.length - BLOCKED_SHOWN;
    if (more > 0) out.push("", `And ${more} more: run with \`--format json\` for all of them.`);
  }
  return `${out.join("\n")}\n`;
}
