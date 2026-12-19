import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { isCronAuthorized } from "@/lib/cron-auth";
import { emailConfigured } from "@/lib/email";
import { pruneSendCounters } from "@/lib/email-batch";
import { pruneEmailOutbox } from "@/lib/email-outbox";
import { refreshFacetIndex } from "@/lib/facets/state";
import { runLeadDigests } from "@/lib/leads/digest";
import { retryLeadEmails } from "@/lib/leads/outbox";
import { LISTINGS_TAG } from "@/lib/listings/cache-tags";
import { syncAllSources } from "@/lib/mls/sync";
import { backfillKeywordTsv, recordKeywordTsvVersion } from "@/lib/search/keyword-backfill";
import { KEYWORD_TSV_VERSION } from "@/lib/search/keyword-text";
import { describeError } from "@/lib/mls/write-errors";

export const maxDuration = 300;

/** Leaves 45 s of the function's limit for the last page, bookkeeping and the response. */
const BUDGET_MS = (maxDuration - 45) * 1000;

/**
 * Scheduled MLS sync. Vercel Cron calls this with `Authorization: Bearer
 * $CRON_SECRET` (see vercel.json); any other scheduler can do the same.
 *
 * - Default: an incremental sync. It stops between pages before the time
 *   budget runs out and ends `partial`; the next call carries on from the
 *   saved cursor.
 * - `?purge=1`: only the purge (listings that left the feed), no incremental.
 *   It aborts if it would remove more than 5% of the listings; add
 *   `&allowLargePurge=1` once you've checked the feed really dropped them.
 *   It also prunes old email send counters and dead outbox rows (best effort,
 *   not in the status).
 *
 * After any change (even by a run that then failed), the cached listing data
 * (home page stats, area guides…) is revalidated. Every run then recounts the facet pages
 * and updates which may be indexed (src/lib/facets/state.ts; best effort, not in the
 * status). 200 when every source
 * succeeded, stopped partway, or skipped an incremental sync because another
 * run was still going (recorded in sync_runs); 500 if any failed. A purge
 * that can't start because a sync holds the source waits for it, and fails
 * (500, recorded) if it still can't: it must never go missing quietly.
 *
 * Every run (every 15 minutes on Vercel Pro) also tries the staff's 7 a.m.
 * morning summary (src/lib/leads/digest.ts), so it goes out by about 7:15
 * Eastern: before 7 a.m. it does nothing, and it never sends twice a day.
 * Before it, lead and assignment notices whose send failed are retried from
 * `email_outbox` (src/lib/email-outbox.ts; a few per run within the sync's
 * budget, best effort).
 * Neither outcome changes the status. Then listings with a stale `keyword_tsv`
 * (null, or an older KEYWORD_TSV_VERSION) get it rewritten (`backfillKeywordTsv`,
 * batch after batch in the time left; best effort, not in the status, logged when
 * it rewrote any, and then, with none left, the version recorded in app_flags
 * by `recordKeywordTsvVersion`). `email.configured` says whether
 * RESEND_API_KEY is set (false: nothing is being sent).
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const params = request.nextUrl.searchParams;
  const purge = params.get("purge") === "1";
  if (purge) {
    // Daily housekeeping: email_send_counters rows older than 90 days (email-batch.ts).
    await pruneSendCounters().catch((e) =>
      console.error(`[cron] email counter prune failed: ${describeError(e)}`),
    );
    // And email_outbox rows dead for more than 30 days (email-outbox.ts).
    await pruneEmailOutbox().then(
      (pruned) => console.info(`[cron] email outbox: pruned ${pruned} dead rows`),
      (e) => console.error(`[cron] email outbox prune failed: ${describeError(e)}`),
    );
  }
  const results = await syncAllSources({
    mode: purge ? "purge" : "incremental",
    allowLargePurge: params.get("allowLargePurge") === "1",
    deadline: Date.now() + BUDGET_MS,
  });
  if (results.some((r) => (r.ok ? r.result.changed : r.changed))) {
    revalidateTag(LISTINGS_TAG, "max");
  }
  // Every run, not only after changes: a page's 14-day grace ends by the clock. Never throws.
  await refreshFacetIndex({ deadline: started + BUDGET_MS });
  if (emailConfigured()) {
    await retryLeadEmails({ deadline: started + BUDGET_MS }).catch((e) =>
      console.error(`[cron] email outbox failed: ${describeError(e)}`),
    );
  }
  const digests = await runLeadDigests({ deadline: started + (maxDuration - 15) * 1000 }).catch(
    (e) => {
      console.error(`[cron] morning summary failed: ${describeError(e)}`);
      return { ok: false as const };
    },
  );
  // Last, so it only uses time left over within the sync's budget.
  await backfillKeywordTsv(db, { deadline: started + BUDGET_MS })
    .then(async (rewrote) => {
      if (rewrote === 0) return;
      console.info(`[cron] keyword search: rewrote ${rewrote} listings`);
      // Only after a run that wrote: with no stale row left, the version is recorded.
      if (await recordKeywordTsvVersion(db)) {
        console.info(`[cron] keyword search: vectors at version ${KEYWORD_TSV_VERSION}`);
      }
    })
    .catch((e) => console.error(`[cron] keyword backfill failed: ${describeError(e)}`));
  const failed = results.some((r) => !r.ok);
  return NextResponse.json(
    { results, digests, email: { configured: emailConfigured() } },
    { status: failed ? 500 : 200 },
  );
}
