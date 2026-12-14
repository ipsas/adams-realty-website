import { BASE_ERROR_CODES } from "@better-auth/core/error";
import { APIError } from "better-auth/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type BlockedLogin, dashboardLoginBlocks, hiddenAgents } from "@/config/hidden-agents";
import type { Executor } from "@/db";
import { captureConsole } from "@/test/console";
import {
  isBlockedAgent,
  isLoginBlockedForUser,
  isSessionResponse,
  type LoginHookContext,
  refuseBlockedLogin,
  refuseBlockedSession,
  refuseBlockedSessionUse,
  withoutBlockedSession,
} from "./blocked-login";

afterEach(() => vi.restoreAllMocks());

const ERIKA = { slug: "erika-lane", name: "Erika Lane", mlsAgentId: "NORRISERIKA" };
const OTHER_AGENT = { slug: "emily-cooper", name: "Emily Cooper", mlsAgentId: "TESTAGENT2" };

/** Better Auth's own errors, built as its endpoints build them. */
const wrongPassword = APIError.from("UNAUTHORIZED", BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
const invalidToken = APIError.from("BAD_REQUEST", BASE_ERROR_CODES.INVALID_TOKEN);
const sameError = (expected: APIError) =>
  expect.objectContaining({ statusCode: expected.statusCode, body: expected.body });

/**
 * A stand-in for the database: the agents row linked to the user (or none), and the sessions
 * delete. Records what was asked, so a test can see that no query ran.
 */
function fakeDb(row?: typeof ERIKA, deleteFails = false) {
  const query = {
    from: () => query,
    where: () => query,
    limit: async () => (row ? [row] : []),
  };
  const select = vi.fn(() => query);
  const deleteWhere = vi.fn(async () => {
    if (deleteFails) throw new Error("connection lost");
  });
  const del = vi.fn(() => ({ where: deleteWhere }));
  return { executor: { select, delete: del } as unknown as Executor, select, del, deleteWhere };
}

describe("the dashboard login blocks config", () => {
  it("turns off Erika Lane's login (formerly Erika Norris) by slug, MLS agent ID and both names", () => {
    expect(dashboardLoginBlocks).toEqual([
      { slug: "erika-lane", mlsAgentIds: ["NORRISERIKA"], names: ["Erika Lane", "Erika Norris"] },
    ]);
  });

  it("holds no email address", () => {
    expect(JSON.stringify(dashboardLoginBlocks)).not.toContain("@");
  });

  it("is its own list: the public hide neither adds to it nor takes from it", () => {
    expect(hiddenAgents.some((h) => h.slug === "erika-lane")).toBe(true);
    // Still hidden from the public site, yet able to sign in once her entry here is removed.
    expect(isBlockedAgent(ERIKA, [])).toBe(false);
    // Blocked without being hidden.
    const onlyBlocked: BlockedLogin[] = [
      { slug: "emily-cooper", mlsAgentIds: [], names: ["Emily Cooper"] },
    ];
    expect(hiddenAgents.some((h) => h.slug === "emily-cooper")).toBe(false);
    expect(isBlockedAgent(OTHER_AGENT, onlyBlocked)).toBe(true);
  });
});

describe("isBlockedAgent", () => {
  it("matches the slug in any case", () => {
    expect(isBlockedAgent({ slug: "erika-lane" })).toBe(true);
    expect(isBlockedAgent({ slug: "Erika-Lane" })).toBe(true);
    expect(isBlockedAgent({ slug: " ERIKA-LANE " })).toBe(true);
  });

  it("matches the MLS agent ID in any case, trimmed", () => {
    expect(isBlockedAgent({ mlsAgentId: "NORRISERIKA" })).toBe(true);
    expect(isBlockedAgent({ mlsAgentId: "norriserika" })).toBe(true);
    expect(isBlockedAgent({ mlsAgentId: " NorrisErika " })).toBe(true);
  });

  it("matches either name, in any order and case, so a corrected slug or ID still matches", () => {
    expect(isBlockedAgent({ slug: "erika-norris", name: "Erika Norris" })).toBe(true);
    expect(isBlockedAgent({ slug: "e-lane", name: "Lane, Erika", mlsAgentId: "X1" })).toBe(true);
    expect(isBlockedAgent({ name: "ERIKA M. LANE" })).toBe(true);
  });

  it("doesn't match another agent, a near name or an empty row", () => {
    expect(isBlockedAgent(OTHER_AGENT)).toBe(false);
    expect(isBlockedAgent({ name: "Erika Smith" })).toBe(false);
    expect(isBlockedAgent({ name: "Jane Lane" })).toBe(false);
    expect(isBlockedAgent({ slug: null, name: null, mlsAgentId: null })).toBe(false);
    expect(isBlockedAgent({})).toBe(false);
  });

  it("matches nobody when the list is empty", () => {
    expect(isBlockedAgent(ERIKA, [])).toBe(false);
    expect(isBlockedAgent({ slug: "erika-lane" }, [])).toBe(false);
  });
});

describe("isLoginBlockedForUser", () => {
  it("is true for the user linked to a blocked agents row", async () => {
    const { executor, select } = fakeDb(ERIKA);
    expect(await isLoginBlockedForUser("u-erika", executor)).toBe(true);
    expect(select).toHaveBeenCalledOnce();
  });

  it("is false for another agent's user and for a user with no agents row (an admin, a buyer)", async () => {
    expect(await isLoginBlockedForUser("u-agent", fakeDb(OTHER_AGENT).executor)).toBe(false);
    expect(await isLoginBlockedForUser("u-admin", fakeDb().executor)).toBe(false);
  });

  it("does no work at all when the list is empty", async () => {
    const { executor, select } = fakeDb(ERIKA);
    expect(await isLoginBlockedForUser("u-erika", executor, [])).toBe(false);
    expect(select).not.toHaveBeenCalled();
  });
});

describe("withoutBlockedSession (getSession's check)", () => {
  const session = (id: string) => ({ session: { token: `t-${id}` }, user: { id } });

  it("reads a blocked user as signed out and ends their sessions", async () => {
    const { executor, del, deleteWhere } = fakeDb(ERIKA);
    expect(await withoutBlockedSession(session("u-erika"), executor)).toBeNull();
    expect(del).toHaveBeenCalledOnce();
    expect(deleteWhere).toHaveBeenCalledOnce();
  });

  it("still reads them as signed out when ending the sessions fails, with one log line", async () => {
    const { output } = captureConsole();
    const { executor } = fakeDb(ERIKA, true);
    expect(await withoutBlockedSession(session("u-erika"), executor)).toBeNull();
    expect(output()).toEqual(["[auth] blocked login: could not end its sessions"]);
  });

  it("returns everyone else's session unchanged, ending nothing", async () => {
    const { executor, del } = fakeDb(OTHER_AGENT);
    const s = session("u-agent");
    expect(await withoutBlockedSession(s, executor)).toBe(s);
    expect(await withoutBlockedSession(session("u-admin"), fakeDb().executor)).not.toBeNull();
    expect(del).not.toHaveBeenCalled();
  });

  it("passes signed-out (null) through, and with an empty list runs no query", async () => {
    const { executor, select } = fakeDb(ERIKA);
    expect(await withoutBlockedSession(null, executor)).toBeNull();
    const s = session("u-erika");
    expect(await withoutBlockedSession(s, executor, [])).toBe(s);
    expect(select).not.toHaveBeenCalled();
  });
});

describe("isSessionResponse", () => {
  it("recognizes Better Auth's { session, user } and nothing else", () => {
    expect(isSessionResponse({ session: { id: "s1" }, user: { id: "u1" } })).toBe(true);
    for (const other of [null, undefined, "x", 1, {}, { user: null }, { user: { id: 1 } }]) {
      expect(isSessionResponse(other)).toBe(false);
    }
    expect(isSessionResponse(wrongPassword)).toBe(false);
  });
});

describe("refuseBlockedSession (databaseHooks.session.create.before)", () => {
  const isBlocked = vi.fn(async (userId: string) => userId === "u-erika");

  it("refuses a blocked user's new session with Better Auth's own wrong-password error", async () => {
    await expect(refuseBlockedSession("u-erika", isBlocked)).rejects.toEqual(
      sameError(wrongPassword),
    );
    await expect(refuseBlockedSession("u-erika", isBlocked)).rejects.toBeInstanceOf(APIError);
    expect(wrongPassword.body).toMatchObject({
      code: "INVALID_EMAIL_OR_PASSWORD",
      message: "Invalid email or password",
    });
  });

  it("lets everyone else's session be created", async () => {
    await expect(refuseBlockedSession("u-agent", isBlocked)).resolves.toBeUndefined();
    expect(isBlocked).toHaveBeenLastCalledWith("u-agent");
  });
});

describe("refuseBlockedSessionUse (hooks.before, Better Auth's own session endpoints)", () => {
  const signedOut = APIError.from("UNAUTHORIZED", {
    message: "Unauthorized",
    code: "UNAUTHORIZED",
  });
  const read = (id: string | null) =>
    vi.fn(async () => (id ? { session: { token: "t" }, user: { id } } : null));

  it("refuses the blocked user's session with the endpoints' own signed-out error and ends it", async () => {
    const { executor, del } = fakeDb(ERIKA);
    for (const path of ["/update-user", "/change-password", "/list-sessions", "/list-accounts"]) {
      await expect(refuseBlockedSessionUse(path, read("u-erika"), executor)).rejects.toEqual(
        sameError(signedOut),
      );
    }
    expect(del).toHaveBeenCalledTimes(4);
    expect(signedOut.body).toMatchObject({ code: "UNAUTHORIZED", message: "Unauthorized" });
  });

  it("lets other sessions and no session through", async () => {
    const { executor, del } = fakeDb(OTHER_AGENT);
    await expect(refuseBlockedSessionUse("/update-user", read("u-agent"), executor)).resolves.toBe(
      undefined,
    );
    await expect(refuseBlockedSessionUse("/update-user", read(null), executor)).resolves.toBe(
      undefined,
    );
    expect(del).not.toHaveBeenCalled();
  });

  it("doesn't read the session on paths that start or end one, or with an empty list", async () => {
    const { executor, select } = fakeDb(ERIKA);
    const paths = [
      "/sign-in/email",
      "/sign-in/social",
      "/sign-up/email",
      "/callback/:id",
      "/sign-out",
      "/get-session",
      "/request-password-reset",
      "/reset-password",
      "/reset-password/:token",
      "/ok",
      "/error",
    ];
    for (const path of paths) {
      const session = read("u-erika");
      await expect(refuseBlockedSessionUse(path, session, executor)).resolves.toBeUndefined();
      expect(session).not.toHaveBeenCalled();
    }
    const session = read("u-erika");
    await refuseBlockedSessionUse("/update-user", session, executor, []);
    expect(session).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });
});

describe("refuseBlockedLogin (hooks.before)", () => {
  const BLOCKED_ID = "u-erika";
  const isBlocked = vi.fn(async (userId: string) => userId === BLOCKED_ID);

  /** A hook context with two users and a reset link each; dummy addresses only. */
  function hookCtx(path: string, input: { body?: unknown; query?: unknown } = {}) {
    const byEmail: Record<string, string> = {
      "blocked@example.test": BLOCKED_ID,
      "agent@example.test": "u-agent",
    };
    const byIdentifier: Record<string, string> = {
      "reset-password:tok-blocked": BLOCKED_ID,
      "reset-password:tok-agent": "u-agent",
    };
    const findUserByEmail = vi.fn(async (email: string) =>
      byEmail[email] ? { user: { id: byEmail[email] } } : null,
    );
    const findVerificationValue = vi.fn(async (identifier: string) =>
      byIdentifier[identifier] ? { value: byIdentifier[identifier] } : null,
    );
    const ctx: LoginHookContext = {
      path,
      ...input,
      context: {
        internalAdapter: { findUserByEmail, findVerificationValue },
        password: { config: { maxPasswordLength: 128 } },
      },
    };
    return { ctx, findUserByEmail, findVerificationValue };
  }
  const refuse = (ctx: LoginHookContext, list = dashboardLoginBlocks) =>
    refuseBlockedLogin(ctx, list, isBlocked);

  describe("/sign-in/email", () => {
    const signIn = (email: unknown, password: unknown = "correct horse") =>
      hookCtx("/sign-in/email", { body: { email, password, rememberMe: true } });

    it("hands the endpoint an empty password for the blocked login, the rest as sent", async () => {
      const { ctx, findUserByEmail } = signIn("Blocked@Example.TEST");
      // The endpoint runs all its checks and refuses it as a wrong password (no account has "").
      expect(await refuse(ctx)).toEqual({
        context: { body: { email: "Blocked@Example.TEST", password: "", rememberMe: true } },
      });
      // Found as the endpoint finds users.
      expect(findUserByEmail).toHaveBeenCalledWith("blocked@example.test");
    });

    it("lets every other user, and an unknown email, through to the endpoint as sent", async () => {
      for (const email of ["agent@example.test", "nobody@example.test"]) {
        const { ctx } = signIn(email);
        await expect(refuse(ctx)).resolves.toBeUndefined();
      }
    });

    it("leaves a too-long password and a malformed body to the endpoint's own checks", async () => {
      const long = signIn("blocked@example.test", "x".repeat(129));
      await expect(refuse(long.ctx)).resolves.toBeUndefined();
      expect(long.findUserByEmail).not.toHaveBeenCalled();
      for (const body of [
        undefined,
        {},
        { email: 1, password: "p" },
        { email: "blocked@example.test" },
      ]) {
        const { ctx, findUserByEmail } = hookCtx("/sign-in/email", { body });
        await expect(refuse(ctx)).resolves.toBeUndefined();
        expect(findUserByEmail).not.toHaveBeenCalled();
      }
    });
  });

  describe("/reset-password", () => {
    it("refuses the blocked login's link with the endpoint's own invalid-token error", async () => {
      const fromBody = hookCtx("/reset-password", {
        body: { token: "tok-blocked", newPassword: "new password 1" },
      });
      await expect(refuse(fromBody.ctx)).rejects.toEqual(sameError(invalidToken));
      expect(fromBody.findVerificationValue).toHaveBeenCalledWith("reset-password:tok-blocked");
      const fromQuery = hookCtx("/reset-password", {
        body: { newPassword: "new password 1" },
        query: { token: "tok-blocked" },
      });
      await expect(refuse(fromQuery.ctx)).rejects.toEqual(sameError(invalidToken));
    });

    it("lets every other link, an unknown one and a missing one through to the endpoint", async () => {
      for (const token of ["tok-agent", "tok-unknown", "", undefined]) {
        const { ctx } = hookCtx("/reset-password", { body: { token, newPassword: "pw 123456" } });
        await expect(refuse(ctx)).resolves.toBeUndefined();
      }
    });
  });

  it("leaves every other path alone", async () => {
    for (const path of ["/sign-up/email", "/request-password-reset", "/get-session", "/sign-out"]) {
      const { ctx, findUserByEmail, findVerificationValue } = hookCtx(path, {
        body: { email: "blocked@example.test", password: "pw 123456", token: "tok-blocked" },
      });
      await expect(refuse(ctx)).resolves.toBeUndefined();
      expect(findUserByEmail).not.toHaveBeenCalled();
      expect(findVerificationValue).not.toHaveBeenCalled();
    }
  });

  it("does no work at all when the list is empty", async () => {
    isBlocked.mockClear();
    const signIn = hookCtx("/sign-in/email", {
      body: { email: "blocked@example.test", password: "pw 123456" },
    });
    const reset = hookCtx("/reset-password", { body: { token: "tok-blocked", newPassword: "pw" } });
    await expect(refuse(signIn.ctx, [])).resolves.toBeUndefined();
    await expect(refuse(reset.ctx, [])).resolves.toBeUndefined();
    expect(signIn.findUserByEmail).not.toHaveBeenCalled();
    expect(reset.findVerificationValue).not.toHaveBeenCalled();
    expect(isBlocked).not.toHaveBeenCalled();
  });
});
