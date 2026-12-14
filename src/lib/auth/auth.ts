import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { site } from "@/config/site";
import { db } from "@/db";
import { accounts, sessions, users, verifications } from "@/db/schema";
import { env, vercelOrigins } from "@/lib/env";
import {
  isLoginBlockedForUser,
  isSessionResponse,
  refuseBlockedLogin,
  refuseBlockedSession,
  refuseBlockedSessionUse,
  withoutBlockedSession,
} from "./blocked-login";
import { sendPasswordReset } from "./reset-email";
import { checkSignUp } from "./sign-up-guard";

export const auth = betterAuth({
  appName: site.name,
  baseURL: env.NEXT_PUBLIC_SITE_URL,
  // A Vercel deployment answers on several hostnames (deployment, branch, production).
  trustedOrigins: [env.NEXT_PUBLIC_SITE_URL, ...vercelOrigins()],
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: users, session: sessions, account: accounts, verification: verifications },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
    revokeSessionsOnPasswordReset: true,
    async sendResetPassword({ user, url }) {
      // A turned-off dashboard login (src/lib/auth/blocked-login.ts) gets no link; the
      // request still answers as usual. Never throws, as sendPasswordReset doesn't.
      const blocked = await isLoginBlockedForUser(user.id).catch(() => {
        console.error("[auth] blocked login: check failed, reset email not sent");
        return true;
      });
      if (blocked) return;
      await sendPasswordReset({ user, url });
    },
  },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
  user: {
    additionalFields: {
      // `input: false` — nobody can choose their own role at sign-up. Roles
      // are changed only by admins through `changeUserRole` in src/server/actions/dashboard.ts.
      role: {
        type: ["user", "agent", "admin"],
        required: false,
        defaultValue: "user",
        input: false,
      },
      phone: { type: "string", required: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    // Signed cookie cache avoids a DB hit on every request. Role changes
    // therefore take up to this long to apply to an existing session.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  databaseHooks: {
    // No session at all for a turned-off dashboard login, whichever path signs them in.
    session: { create: { before: (session) => refuseBlockedSession(session.userId) } },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // A turned-off dashboard login (blocked-login.ts): sign-in and password reset refused,
      // and its session can't be used on Better Auth's own endpoints (/change-password, …).
      const refusedSignIn = await refuseBlockedLogin(ctx);
      if (refusedSignIn) return refusedSignIn;
      await refuseBlockedSessionUse(ctx.path, async () => {
        // Read without refreshing, and leave the context as found: endpoints read their own
        // session, some only from the database (getSessionFromCtx returns a set one as is).
        const previous = ctx.context.session;
        try {
          return await getSessionFromCtx(ctx, { disableRefresh: true });
        } finally {
          ctx.context.session = previous;
        }
      });
      // Spam checks on email sign-up (honeypot, timer, per-IP and per-email limits).
      // Only for HTTP requests: server-side calls (none today) aren't forms.
      if (ctx.path !== "/sign-up/email" || !ctx.request) return;
      const body = ctx.body as { email?: unknown } | undefined;
      const email = typeof body?.email === "string" ? body.email : null;
      const verdict = await checkSignUp(db, ctx.request.headers, email);
      if (!verdict.ok) throw new APIError(verdict.status, { message: verdict.message });
    }),
    // The browser's session check (/api/auth/get-session) can answer from the 5-minute
    // cookie cache: a turned-off login reads as signed out there too, its sessions are ended
    // and its cookies cleared. Server-side reads go through getSession (session.ts) instead.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/get-session" || !ctx.request) return;
      const returned = ctx.context.returned;
      if (!isSessionResponse(returned) || (await withoutBlockedSession(returned))) return;
      deleteSessionCookie(ctx);
      return ctx.json(null);
    }),
  },
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
