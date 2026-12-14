import { hashPassword } from "better-auth/crypto";
import type { SQL } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { captureConsole } from "@/test/console";
import { auth } from "./auth";
import { withoutBlockedSession } from "./blocked-login";

/**
 * The real Better Auth config (auth.ts) over HTTP, for a turned-off dashboard login: Better
 * Auth's in-memory adapter stands in for Postgres, and a stand-in "@/db" answers
 * blocked-login's two queries (the user's agents row; deleting their sessions) from the same
 * memory. Each answer is compared with the one Better Auth gives without the block.
 */

type Row = Record<string, unknown>;
const mem = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [] } as Record<string, Row[]>,
  /** The agents row linked to each user id. */
  agentRows: new Map<string, { slug: string; name: string; mlsAgentId: string | null }>(),
  resetEmails: [] as { user: { id: string }; url: string }[],
  /** Makes the agents query fail, as a database outage would. */
  agentsQueryFails: false,
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(mem.store) };
});
vi.mock("@/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  // Both queries filter on one user id: `eq(agents.userId, id)`, `eq(sessions.userId, id)`.
  const userId = (where: SQL) => new PgDialect().sqlToQuery(where).params[0] as string;
  const db = {
    select: () => ({
      from: () => ({
        where: (where: SQL) => ({
          limit: async () => {
            if (mem.agentsQueryFails) throw new Error("connection lost");
            const row = mem.agentRows.get(userId(where));
            return row ? [row] : [];
          },
        }),
      }),
    }),
    delete: () => ({
      where: async (where: SQL) => {
        const id = userId(where);
        mem.store.session = mem.store.session.filter((s) => s.userId !== id);
      },
    }),
  };
  return { db };
});
vi.mock("./reset-email", () => ({
  sendPasswordReset: vi.fn(async (args: { user: { id: string }; url: string }) => {
    mem.resetEmails.push(args);
  }),
}));

const ORIGIN = "http://localhost:3000";
const post = (path: string, body: unknown, cookie?: string) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, ...(cookie && { cookie }) },
      body: JSON.stringify(body),
    }),
  );
const get = (path: string, cookie?: string) =>
  auth.handler(new Request(`${ORIGIN}/api/auth${path}`, { headers: cookie ? { cookie } : {} }));
/** The cookies a response set, as the browser would send them back. */
const cookiesOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

const PASSWORD = "pass-word-1234";
const BLOCKED = { id: "u-blocked", email: "blocked@example.test" };
const AGENT = { id: "u-agent", email: "agent@example.test" };
const blockedRow = { slug: "erika-lane", name: "Erika Lane", mlsAgentId: "NORRISERIKA" };
const block = () => mem.agentRows.set(BLOCKED.id, blockedRow);
const sessionsOf = (userId: string) => mem.store.session.filter((s) => s.userId === userId);
const passwordOf = (userId: string) => mem.store.account.find((a) => a.userId === userId)?.password;

/** Signs in over HTTP; the cookies to send back. Only while the user isn't blocked. */
async function signedIn(email: string): Promise<string> {
  const res = await post("/sign-in/email", { email, password: PASSWORD });
  expect(res.status).toBe(200);
  return cookiesOf(res);
}

let hash: string;
afterEach(() => vi.restoreAllMocks());
beforeAll(async () => {
  hash = await hashPassword(PASSWORD);
});
beforeEach(() => {
  const now = new Date();
  mem.store.user = [BLOCKED, AGENT].map((u) => ({
    ...u,
    name: u.id,
    emailVerified: false,
    role: "agent",
    createdAt: now,
    updatedAt: now,
  }));
  mem.store.account = [BLOCKED, AGENT].map((u) => ({
    id: `a-${u.id}`,
    accountId: u.id,
    providerId: "credential",
    userId: u.id,
    password: hash,
    createdAt: now,
    updatedAt: now,
  }));
  mem.store.session = [];
  mem.store.verification = [];
  mem.resetEmails = [];
  mem.agentsQueryFails = false;
  mem.agentRows.clear();
  mem.agentRows.set(AGENT.id, { slug: "emily-cooper", name: "Emily Cooper", mlsAgentId: null });
});

describe("sign-in", () => {
  it("answers the blocked login exactly as a wrong password, right password or not", async () => {
    block();
    const wrong = await post("/sign-in/email", { email: AGENT.email, password: "wrong-pass-1" });
    const expected = await wrong.text();
    for (const password of [PASSWORD, "wrong-pass-1"]) {
      const res = await post("/sign-in/email", { email: "Blocked@Example.test", password });
      expect(res.status).toBe(401);
      expect(await res.text()).toBe(expected);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    expect(JSON.parse(expected)).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
    expect(sessionsOf(BLOCKED.id)).toEqual([]);
    await signedIn(AGENT.email);
  });

  it("answers a malformed request for the blocked login as for anyone (the endpoint's checks run first)", async () => {
    block();
    const malformed = (email: string) =>
      post("/sign-in/email", { email, password: PASSWORD, rememberMe: "yes" });
    const other = await malformed(AGENT.email);
    const blocked = await malformed(BLOCKED.email);
    expect(other.status).toBe(400);
    expect(blocked.status).toBe(other.status);
    expect(await blocked.text()).toBe(await other.text());
    const tooLong = (email: string) => post("/sign-in/email", { email, password: "x".repeat(129) });
    const [a, b] = [await tooLong(AGENT.email), await tooLong(BLOCKED.email)];
    expect(b.status).toBe(400);
    expect(await b.text()).toBe(await a.text());
  });

  it("creates no session for the blocked user by any path (databaseHooks)", async () => {
    block();
    const { internalAdapter } = await auth.$context;
    await expect(internalAdapter.createSession(BLOCKED.id)).rejects.toMatchObject({
      statusCode: 401,
      body: { code: "INVALID_EMAIL_OR_PASSWORD" },
    });
    expect(await internalAdapter.createSession(AGENT.id)).toMatchObject({ userId: AGENT.id });
  });

  it("lets the next person sign in on a browser still holding the blocked user's cookie", async () => {
    const old = await signedIn(BLOCKED.email);
    block();
    const res = await post("/sign-in/email", { email: AGENT.email, password: PASSWORD }, old);
    expect(res.status).toBe(200);
  });
});

describe("an existing session", () => {
  it("reads as signed out at /get-session, even from the cookie cache, with its cookies cleared", async () => {
    const cookie = await signedIn(BLOCKED.email);
    // Only the signed cookie cache can answer once the row is gone, and it does.
    mem.store.session = [];
    expect((await (await get("/get-session", cookie)).json())?.user.id).toBe(BLOCKED.id);
    block();
    const res = await get("/get-session", cookie);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("null");
    const cleared = res.headers.getSetCookie().join("\n");
    expect(cleared).toMatch(/session_token=;[^\n]*Max-Age=0/i);
    expect(cleared).toMatch(/session_data=;[^\n]*Max-Age=0/i);
  });

  it("is ended at /get-session; another user's session reads as usual", async () => {
    const cookie = await signedIn(BLOCKED.email);
    const agentCookie = await signedIn(AGENT.email);
    block();
    expect(await (await get("/get-session", cookie)).text()).toBe("null");
    expect(sessionsOf(BLOCKED.id)).toEqual([]);
    expect((await (await get("/get-session", agentCookie)).json()).user.id).toBe(AGENT.id);
    expect(sessionsOf(AGENT.id)).toHaveLength(1);
  });

  it("server-side, Better Auth still returns it; getSession's check reads it as signed out", async () => {
    const cookie = await signedIn(BLOCKED.email);
    block();
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.id).toBe(BLOCKED.id);
    expect(await withoutBlockedSession(session)).toBeNull();
    expect(sessionsOf(BLOCKED.id)).toEqual([]);
  });

  it("can't be used on Better Auth's own endpoints, live or from the cookie cache", async () => {
    const cookie = await signedIn(BLOCKED.email);
    const signedOut = await (await get("/list-sessions")).text();
    block();
    const calls = () => [
      post("/update-user", { name: "Changed" }, cookie),
      post("/change-password", { currentPassword: PASSWORD, newPassword: "new-pass-1234" }, cookie),
      get("/list-sessions", cookie),
      get("/list-accounts", cookie),
    ];
    for (const res of await Promise.all(calls())) {
      expect(res.status).toBe(401);
      expect(await res.text()).toBe(signedOut);
    }
    expect(sessionsOf(BLOCKED.id)).toEqual([]);
    // The row is gone now; the cookie cache alone still can't be used.
    for (const res of await Promise.all(calls())) expect(res.status).toBe(401);
    expect(passwordOf(BLOCKED.id)).toBe(hash);
    expect(mem.store.user.find((u) => u.id === BLOCKED.id)?.name).toBe(BLOCKED.id);
  });

  it("leaves another user's account endpoints working", async () => {
    block();
    const cookie = await signedIn(AGENT.email);
    expect((await post("/update-user", { name: "Emily" }, cookie)).status).toBe(200);
    const change = { currentPassword: PASSWORD, newPassword: "new-pass-1234" };
    expect((await post("/change-password", change, cookie)).status).toBe(200);
  });

  it("leaves another user's database-only checks strict: a revoked session isn't taken from the cache", async () => {
    block();
    const cookie = await signedIn(AGENT.email);
    mem.store.session = []; // revoked server-side; the cookie cache alone remains
    // /get-access-token reads the session from the database only (Better Auth's own rule).
    const res = await post("/get-access-token", { accountId: `a-${AGENT.id}` }, cookie);
    expect(res.status).toBe(401);
  });
});

describe("password reset", () => {
  const request = (email: string) =>
    post("/request-password-reset", { email, redirectTo: "/reset-password" });

  it("sends the blocked user no email, with the same answer as for anyone", async () => {
    block();
    const blocked = await request(BLOCKED.email);
    const other = await request(AGENT.email);
    const nobody = await request("nobody@example.test");
    expect(blocked.status).toBe(200);
    const answer = await blocked.text();
    expect(answer).toBe(await other.text());
    expect(answer).toBe(await nobody.text());
    expect(mem.resetEmails.map((e) => e.user.id)).toEqual([AGENT.id]);
  });

  it("sends no email, with the usual answer, when the check itself fails", async () => {
    const usual = await (await request(AGENT.email)).text();
    mem.resetEmails = [];
    mem.agentsQueryFails = true;
    const { output } = captureConsole();
    const res = await request(AGENT.email);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(usual);
    expect(mem.resetEmails).toEqual([]);
    expect(output()).toContain("[auth] blocked login: check failed, reset email not sent");
  });

  it("refuses the blocked user's link as invalid and never changes the password", async () => {
    // A link sent before the block: its token, as Better Auth stored it.
    await request(BLOCKED.email);
    const token = new URL(mem.resetEmails[0].url).pathname.split("/").pop()!;
    block();
    const invalid = await post("/reset-password", {
      token: "no-such-token",
      newPassword: "new-pass-1234",
    });
    const res = await post("/reset-password", { token, newPassword: "new-pass-1234" });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe(await invalid.text());
    expect(passwordOf(BLOCKED.id)).toBe(hash);
  });

  it("still resets another user's password", async () => {
    block();
    await request(AGENT.email);
    const token = new URL(mem.resetEmails[0].url).pathname.split("/").pop()!;
    const res = await post("/reset-password", { token, newPassword: "new-pass-1234" });
    expect(res.status).toBe(200);
    expect(passwordOf(AGENT.id)).not.toBe(hash);
  });
});
