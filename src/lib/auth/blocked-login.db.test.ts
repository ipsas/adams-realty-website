import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, agents, sessions, users } from "@/db/schema";
import { closeDb } from "@/test/db/helpers";
import {
  isLoginBlockedForUser,
  refuseBlockedSession,
  revokeUserSessions,
  withoutBlockedSession,
} from "./blocked-login";

beforeEach(async () => {
  await db.execute(sql`truncate table users, agents restart identity cascade`);
  await seed();
});
afterAll(closeDb);

/**
 * The blocked agent's user, another agent's user and an admin (no agents row), each with a
 * password account and live sessions. Dummy addresses only.
 */
async function seed() {
  await db.insert(users).values([
    { id: "u-blocked", name: "Erika Lane", email: "blocked@example.test", role: "agent" },
    { id: "u-agent", name: "Emily Cooper", email: "agent@example.test", role: "agent" },
    { id: "u-admin", name: "Admin", email: "admin@example.test", role: "admin" },
  ]);
  await db.insert(agents).values([
    {
      userId: "u-blocked",
      slug: "erika-lane",
      name: "Erika Lane",
      email: "blocked@example.test",
      mlsAgentId: "NORRISERIKA",
    },
    { userId: "u-agent", slug: "emily-cooper", name: "Emily Cooper", email: "agent@example.test" },
  ]);
  await db.insert(accounts).values(
    ["u-blocked", "u-agent", "u-admin"].map((userId) => ({
      id: `a-${userId}`,
      accountId: userId,
      providerId: "credential",
      userId,
      password: "not-a-real-hash",
    })),
  );
  const expiresAt = new Date(Date.now() + 3_600_000);
  await db.insert(sessions).values([
    { id: "s-blocked-1", token: "t-blocked-1", userId: "u-blocked", expiresAt },
    { id: "s-blocked-2", token: "t-blocked-2", userId: "u-blocked", expiresAt },
    { id: "s-agent", token: "t-agent", userId: "u-agent", expiresAt },
    { id: "s-admin", token: "t-admin", userId: "u-admin", expiresAt },
  ]);
}

const sessionIds = async () =>
  (await db.select({ id: sessions.id }).from(sessions)).map((s) => s.id).sort();
const counts = async () => ({
  users: (await db.select({ id: users.id }).from(users)).length,
  accounts: (await db.select({ id: accounts.id }).from(accounts)).length,
  agents: (await db.select({ id: agents.id }).from(agents)).length,
});
const sessionOf = (userId: string) => ({ session: { token: `t-${userId}` }, user: { id: userId } });

describe("isLoginBlockedForUser", () => {
  it("is true only for the user linked to the blocked agents row", async () => {
    expect(await isLoginBlockedForUser("u-blocked")).toBe(true);
    expect(await isLoginBlockedForUser("u-agent")).toBe(false);
    expect(await isLoginBlockedForUser("u-admin")).toBe(false);
    expect(await isLoginBlockedForUser("u-unknown")).toBe(false);
    expect(await isLoginBlockedForUser("u-blocked", db, [])).toBe(false);
  });

  it("follows the linked row by MLS agent ID or name when its slug changed", async () => {
    const relink = (set: Partial<typeof agents.$inferInsert>) =>
      db.update(agents).set(set).where(eq(agents.userId, "u-blocked"));
    await relink({ slug: "e-lane" });
    expect(await isLoginBlockedForUser("u-blocked")).toBe(true);
    await relink({ mlsAgentId: "norriserika", name: "Lane, Erika M." });
    expect(await isLoginBlockedForUser("u-blocked")).toBe(true);
    await relink({ mlsAgentId: null, name: "Erika Norris" });
    expect(await isLoginBlockedForUser("u-blocked")).toBe(true);
    await relink({ name: "Someone Else" });
    expect(await isLoginBlockedForUser("u-blocked")).toBe(false);
  });

  it("is false once the agents row is unlinked from the user", async () => {
    await db.update(agents).set({ userId: null }).where(eq(agents.userId, "u-blocked"));
    expect(await isLoginBlockedForUser("u-blocked")).toBe(false);
  });
});

describe("revokeUserSessions", () => {
  it("deletes only that user's sessions, never a user, account or agents row", async () => {
    const before = await counts();
    await revokeUserSessions("u-blocked");
    expect(await sessionIds()).toEqual(["s-admin", "s-agent"]);
    expect(await counts()).toEqual(before);
  });
});

describe("withoutBlockedSession (getSession's check)", () => {
  it("reads the blocked user as signed out and ends all their sessions", async () => {
    expect(await withoutBlockedSession(sessionOf("u-blocked"))).toBeNull();
    expect(await sessionIds()).toEqual(["s-admin", "s-agent"]);
    expect(await counts()).toEqual({ users: 3, accounts: 3, agents: 2 });
  });

  it("keeps another agent's and an admin's sessions", async () => {
    const agent = sessionOf("u-agent");
    const admin = sessionOf("u-admin");
    expect(await withoutBlockedSession(agent)).toBe(agent);
    expect(await withoutBlockedSession(admin)).toBe(admin);
    expect(await sessionIds()).toEqual(["s-admin", "s-agent", "s-blocked-1", "s-blocked-2"]);
  });
});

describe("refuseBlockedSession (databaseHooks.session.create.before)", () => {
  it("refuses only the blocked user's new session", async () => {
    await expect(refuseBlockedSession("u-blocked")).rejects.toMatchObject({
      statusCode: 401,
      body: { code: "INVALID_EMAIL_OR_PASSWORD" },
    });
    await expect(refuseBlockedSession("u-agent")).resolves.toBeUndefined();
    await expect(refuseBlockedSession("u-admin")).resolves.toBeUndefined();
  });
});
