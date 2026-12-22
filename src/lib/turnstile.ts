import type { SpamReason } from "@/lib/spam";

/**
 * Cloudflare Turnstile on the lead forms, server half: the browser runs an invisible check
 * (src/components/ui/turnstile.tsx) and sends its token with the form; submitInquiry
 * (src/lib/leads/submit.ts) asks Cloudflare whether the token is good. Optional: with
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY or TURNSTILE_SECRET_KEY unset, nothing loads in the browser
 * and nothing is checked here.
 *
 * Never a gate: a lead whose token is missing, refused, or can't be checked (Cloudflare down or
 * slow) is still stored and thanked like any other, only flagged as suspected spam (status
 * `spam`, never emailed) for the office to review, like the honeypot and timer signals. A
 * missing or unchecked token spares people the office has worked with (submitInquiry).
 */

/** The form field the token travels in (Turnstile's own name for it). */
export const TURNSTILE_FIELD = "cf-turnstile-response";
export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** How long Cloudflare gets to answer before the lead is stored as "couldn't be checked". */
export const TURNSTILE_TIMEOUT_MS = 3_500;
/** Cloudflare's longest token. */
const MAX_TOKEN_LENGTH = 2_048;

export type TurnstileConfig = {
  secret: string;
  /** Tests pass their own. */
  fetch?: typeof fetch;
  timeoutMs?: number;
};

export type TurnstileReason = Extract<SpamReason, `turnstile-${string}`>;

/**
 * The server's Turnstile settings: on only when both keys are set, since the browser runs the
 * check only with the site key (inlined at build time, so pass `process.env.NEXT_PUBLIC_…`
 * literally) and a check with no token to read would flag every lead.
 */
export function turnstileConfig(keys: {
  siteKey: string | null | undefined;
  secret: string | null | undefined;
}): TurnstileConfig | null {
  const siteKey = keys.siteKey?.trim();
  const secret = keys.secret?.trim();
  return siteKey && secret ? { secret } : null;
}

/** Cloudflare's error codes that are about the token, not about us or them. */
const TOKEN_ERRORS = new Set(["invalid-input-response", "timeout-or-duplicate"]);

/**
 * Checks one form's token with Cloudflare (siteverify, with the client's address). Null when it
 * passed; otherwise why not: `turnstile-missing` (no token: the check never ran, as when a
 * script posts the form), `turnstile-failed` (Cloudflare refused the token) or
 * `turnstile-error` (Cloudflare couldn't be asked or didn't answer in time, or says our secret
 * is wrong). Asks once more after a dropped connection or a 5xx, with an idempotency key so
 * Cloudflare doesn't count the token twice. Never throws, and gives up after `timeoutMs` in all.
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  ip: string | null,
  config: TurnstileConfig,
): Promise<TurnstileReason | null> {
  const response = token?.trim();
  if (!response) return "turnstile-missing";
  if (response.length > MAX_TOKEN_LENGTH) return "turnstile-failed";

  const body = new URLSearchParams({
    secret: config.secret,
    response,
    idempotency_key: crypto.randomUUID(),
  });
  if (ip) body.set("remoteip", ip);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? TURNSTILE_TIMEOUT_MS);
  const ask = () =>
    (config.fetch ?? fetch)(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: controller.signal,
      cache: "no-store",
    });
  try {
    const first = await ask().catch((e: unknown) => {
      if (controller.signal.aborted) throw e;
      return null;
    });
    const res = first && first.status < 500 ? first : await ask();
    if (!res.ok) return unavailable(`http ${res.status}`);
    const result = (await res.json()) as { success?: unknown; "error-codes"?: unknown };
    if (result.success === true) return null;
    const codes = Array.isArray(result["error-codes"])
      ? result["error-codes"].filter((c): c is string => typeof c === "string")
      : [];
    if (!codes.length || codes.some((c) => TOKEN_ERRORS.has(c))) return "turnstile-failed";
    return unavailable(codes.join(","));
  } catch (e) {
    return unavailable(controller.signal.aborted ? "timeout" : (e as Error)?.name || "error");
  } finally {
    clearTimeout(timer);
  }
}

/** Logs why Cloudflare couldn't vouch for a token (never the token, secret or address). */
function unavailable(why: string): TurnstileReason {
  console.warn(`[turnstile] verification unavailable: ${why.slice(0, 80)}`);
  return "turnstile-error";
}
