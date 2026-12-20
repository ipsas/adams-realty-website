/**
 * The weekly crawler report: which search and AI crawlers came, what they asked for and what
 * they got, from server logs (src/lib/seo/crawler-log-parser.ts).
 *
 *   npm run seo:crawlers -- access.log week.ndjson     # Markdown, all files together
 *   npm run seo:crawlers -- --format json access.log   # the same as JSON
 *   vercel logs requests --environment production --since 7d --limit 10000 --json \
 *     | npx tsx scripts/parse-crawler-logs.ts
 *
 * Reads the files named, or standard input, and prints the report. It sends nothing anywhere
 * and needs no database or credentials.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { crawlerReport, reportMarkdown } from "@/lib/seo/crawler-log-parser";

const USAGE = "Usage: npm run seo:crawlers -- [--format md|json] [file ...]";

function main() {
  const { values, positionals } = parseArgs({
    options: { format: { type: "string", default: "md" } },
    allowPositionals: true,
  });
  if (values.format !== "md" && values.format !== "json") throw new Error(USAGE);
  if (!positionals.length && process.stdin.isTTY) throw new Error(USAGE);
  // 0 is standard input.
  const logs = (positionals.length ? positionals : [0]).map((f) => readFileSync(f, "utf8"));
  const report = crawlerReport(logs);
  if (!report.requests) throw new Error("No requests found: is this an access log?");
  process.stdout.write(
    values.format === "json" ? `${JSON.stringify(report, null, 2)}\n` : reportMarkdown(report),
  );
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
