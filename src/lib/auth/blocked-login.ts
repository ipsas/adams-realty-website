import { BASE_ERROR_CODES } from "@better-auth/core/error";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { type BlockedLogin, dashboardLoginBlocks } from "@/config/hidden-agents";
import { db, type Executor } from "@/db";
import { agents, sessions } from "@/db/schema";
import { isHiddenAgent } from "@/lib/agents/hidden";

/**
 * Dashboard logins turned off in code (dashboardLoginBlocks, src/config/hidden-agents.ts):
 * the match, the per-user check, ending a user's sessions, and the refusals that Better Auth's
 * hooks (src/lib/auth/auth.ts) and getSession (src/lib/auth/session.ts) apply. Each refusal
 * is Better Auth's own error, so a turned-off login reads as a wrong password, an invalid
 * reset link or signed out: no new wording. This code deletes only sessions rows (Better
 * Auth's own reset-token lookup clears expired verification rows, as it always does).
 */

type IsBlocked = (userId: string) => Promise<boolean>;

/**
 * Whether an agents row matches `list`: by slug, by MLS agent ID (any case) or by name, the
 * rules isHiddenAgent applies to the public hide. An empty list matches nobody.
 */
export function isBlockedAgent(
  agent: { slug?: string | null; name?: string | null; mlsAgentId?: string | null },
  list: readonly BlockedLogin[] = dashboardLoginBlocks,
): boolean {
  return (
    list.length > 0 &&
    isHiddenAgent(
      agent,
      list.map((b) => ({ ...b, photoPaths: [] })),
    )
  );
}

/**
 * Whether the user's dashboard login is turned off: they are linked (agents.user_id) to an
 * agents row isBlockedAgent matches. No query when `list` is empty.
 */
export async function isLoginBlockedForUser(
  userId: string,
  executor: Executor = db,
  list: readonly BlockedLogin[] = dashboardLoginBlocks,
): Promise<boolean> {
  if (!list.length) return false;
  const [agent] = await executor
    .select({ slug: agents.slug, name: agents.name, mlsAgentId: agents.mlsAgentId })
    .from(agents)
    .where(eq(agents.userId, userId))
    .limit(1);
  return !!agent && isBlockedAgent(agent, list);
}

/** Ends every session the user has: deletes their sessions rows, and nothing else. */
export async function revokeUserSessions(userId: string, executor: Executor = db): Promise<void> {
  await executor.delete(sessions).where(eq(sessions.userId, userId));
}

/** Whether `value` is a session as Better Auth returns one ({ session, user }). */
export function isSessionResponse(value: unknown): value is { user: { id: string } } {
  return typeof (value as { user?: { id?: unknown } } | null)?.user?.id === "string";
}

/**
 * The session, or null when it is a turned-off login's: their sessions are then ended (best
 * effort) and they read as signed out. Run on each read, so it also catches a session that
 * Better Auth answered from its 5-minute signed cookie cache without the database.
 */
export async function withoutBlockedSession<S extends { user: { id: string } }>(
  session: S | null,
  executor: Executor = db,
  list: readonly BlockedLogin[] = dashboardLoginBlocks,
): Promise<S | null> {
  if (!session || !(await isLoginBlockedForUser(session.user.id, executor, list))) return session;
  await revokeUserSessions(session.user.id, executor).catch(() => {
    console.error("[auth] blocked login: could not end its sessions");
  });
  return null;
}

/** Better Auth's wrong-email-or-password error (401), as /sign-in/email throws it. */
function invalidCredentials(): APIError {
  return APIError.from("UNAUTHORIZED", BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
}

/** Better Auth's signed-out error (401), as its endpoints that need a session throw it. */
function signedOut(): APIError {
  return APIError.from("UNAUTHORIZED", { message: "Unauthorized", code: "UNAUTHORIZED" });
}

/**
 * Whether a Better Auth endpoint acts on the session its request carries. Not those that
 * start a session or a reset (an old cookie in a shared browser mustn't stop the next person
 * signing in), /sign-out (it ends the session anyway), /get-session (the after hook answers
 * it with null), or /ok and /error (no session; /error shows a refused Google sign-in).
 */
function actsOnSession(path: string): boolean {
  if (/^\/(sign-in|sign-up|callback)\//.test(path)) return false;
  return ![
    "/sign-out",
    "/get-session",
    "/request-password-reset",
    "/reset-password",
    "/reset-password/:token",
    "/ok",
    "/error",
  ].includes(path);
}

/**
 * hooks.before, for Better Auth's own endpoints that act for the signed-in user
 * (/update-user, /change-password, /list-sessions, /list-accounts, …): a turned-off login's
 * session, read from the database or the cookie cache, is ended and refused with their
 * signed-out error, so it can't change a password or profile before a page has ended it.
 * Other sessions pass; an empty list, an excluded path or no session passes without a check.
 */
export async function refuseBlockedSessionUse(
  path: string,
  readSession: () => Promise<{ user: { id: string } } | null>,
  executor: Executor = db,
  list: readonly BlockedLogin[] = dashboardLoginBlocks,
): Promise<void> {
  if (!list.length || !actsOnSession(path)) return;
  const session = await readSession();
  if (session && !(await withoutBlockedSession(session, executor, list))) throw signedOut();
}

/**
 * databaseHooks.session.create.before: no session for a turned-off login, whichever way they
 * sign in (password, Google, or any later path that creates a session).
 */
export async function refuseBlockedSession(
  userId: string,
  isBlocked: IsBlocked = isLoginBlockedForUser,
): Promise<void> {
  if (await isBlocked(userId)) throw invalidCredentials();
}

/** What refuseBlockedLogin reads from a Better Auth hook context (a plain object in tests). */
export type LoginHookContext = {
  path: string;
  body?: unknown;
  query?: unknown;
  context: {
    internalAdapter: {
      findUserByEmail(email: string): Promise<{ user: { id: string } } | null>;
      findVerificationValue(identifier: string): Promise<{ value: string } | null>;
    };
    password: { config: { maxPasswordLength: number } };
  };
};

/**
 * hooks.before, for a turned-off login: refuses /sign-in/email without checking their
 * password, and /reset-password before the password is changed. Other paths and everyone
 * else pass untouched; an empty list passes without a query.
 *
 * - /sign-in/email, the user behind the typed email (found as the endpoint finds them): the
 *   hook doesn't throw, which would answer before the endpoint's own body, origin and CSRF
 *   checks and so set them apart. It swaps the typed password for an empty one, which no
 *   account has (passwords are at least 8 characters), and returns that as the request:
 *   the endpoint then runs every check as for anyone, and its password check answers with its
 *   own "Invalid email or password" (401). A password too long for the endpoint is left as
 *   typed, so the endpoint refuses it as it does for anyone.
 * - /reset-password: the token's user, from the verification row Better Auth wrote
 *   ("reset-password:<token>", value = user id, read with its own adapter, not consumed),
 *   gets the endpoint's own invalid-token error. Only the link's holder can reach this.
 */
export async function refuseBlockedLogin(
  ctx: LoginHookContext,
  list: readonly BlockedLogin[] = dashboardLoginBlocks,
  isBlocked: IsBlocked = (userId) => isLoginBlockedForUser(userId, db, list),
): Promise<{ context: { body: Record<string, unknown> } } | undefined> {
  if (!list.length) return;
  const { internalAdapter, password } = ctx.context;

  if (ctx.path === "/sign-in/email") {
    const body = ctx.body as Record<string, unknown> | undefined;
    const typed = body?.password;
    if (typeof body?.email !== "string" || typeof typed !== "string") return;
    if (typed.length > password.config.maxPasswordLength) return;
    const found = await internalAdapter.findUserByEmail(body.email.toLowerCase());
    if (!found || !(await isBlocked(found.user.id))) return;
    return { context: { body: { ...body, password: "" } } };
  }

  if (ctx.path === "/reset-password") {
    const token =
      (ctx.body as { token?: unknown } | undefined)?.token ||
      (ctx.query as { token?: unknown } | undefined)?.token;
    if (typeof token !== "string" || !token) return;
    const verification = await internalAdapter.findVerificationValue(`reset-password:${token}`);
    if (verification && (await isBlocked(verification.value))) {
      throw APIError.from("BAD_REQUEST", BASE_ERROR_CODES.INVALID_TOKEN);
    }
  }
}
