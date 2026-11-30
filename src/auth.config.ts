import type { NextAuthConfig } from "next-auth";
import { env } from "@/env";

/**
 * Web session lifetime (browser sign-in only; /api/v1 bearer tokens are separate).
 *
 * - SESSION_IDLE_TIMEOUT: the session cookie/JWT is re-issued on each request,
 *   so this is how long you can be inactive before you're signed out.
 * - SESSION_ABSOLUTE_MAX: hard cap measured from the Google sign-in. Once it's
 *   reached you must sign in again, no matter how active you've been.
 *
 * Auth.js defaults to a 30-day rolling session with no absolute cap, which
 * means a session used at least once a month never expires.
 */
export const SESSION_IDLE_TIMEOUT = 8 * 60 * 60; // 8 hours, in seconds
export const SESSION_ABSOLUTE_MAX = 24 * 60 * 60; // 24 hours, in seconds

/**
 * Edge-safe base auth config, shared by the middleware (which Next runs in the
 * edge runtime) and the full Node-runtime instance in src/auth.ts.
 *
 * It must NOT import Prisma, node:crypto, or anything that pulls them in — the
 * edge runtime can't evaluate them, and if the middleware's module graph does,
 * the middleware fails to load and every request 500s. So the Prisma adapter,
 * the DB-backed Google provider, and the allowlist signIn callback all live
 * only in src/auth.ts. Providers are empty here: the middleware only needs to
 * read and validate the session JWT, which requires just the secret.
 */
export const authConfig = {
  secret: env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: SESSION_IDLE_TIMEOUT },
  trustHost: true,
  providers: [],
  pages: { signIn: "/signin" },
  callbacks: {
    jwt({ token, user }) {
      const now = Math.floor(Date.now() / 1000);
      if (user) {
        // Fresh sign-in: record when it happened for the absolute cap.
        if (user.id) token.userId = user.id;
        token.authTime = now;
        return token;
      }
      // Returning null clears the session cookie and signs the user out.
      // Tokens issued before this cap existed have no authTime and are expired.
      const authTime = token.authTime;
      if (typeof authTime !== "number" || now - authTime > SESSION_ABSOLUTE_MAX) {
        return null;
      }
      return token;
    },
    session({ session, token }) {
      if (token.userId && session.user) {
        session.user.id = token.userId as string;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
