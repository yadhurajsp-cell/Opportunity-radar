import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import type { Database } from "@radar/db";
import { schema } from "@radar/db";
import type { Mailer } from "./mailer";

export const PASSWORD_MIN = 10;

/** Builds the auth server. Kept as a factory so tests can point it at a test database. */
export function createAuth(opts: { db: Database; secret: string; baseURL: string; mailer: Mailer; production: boolean; nextjs?: boolean; signUpPerMinute?: number }) {
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    database: drizzleAdapter(opts.db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 30, // 30 minutes
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await opts.mailer.send({
          to: user.email,
          subject: "Reset your AI Opportunity Radar password",
          text: `Use this link within 30 minutes to choose a new password:\n${url}\n\nIf you didn't ask for this, ignore this email.`,
        });
      },
    },
    user: {
      additionalFields: {
        // Never settable by the person signing up; admins are promoted in the database.
        role: { type: "string", defaultValue: "user", input: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14, // 14 days
      updateAge: 60 * 60 * 24, // refresh once a day
    },
    rateLimit: {
      enabled: opts.production,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: opts.signUpPerMinute ?? 5 },
        "/request-password-reset": { window: 300, max: 3 },
      },
    },
    advanced: {
      useSecureCookies: opts.production,
    },
    // nextCookies lets server actions set auth cookies; it needs a Next.js request.
    plugins: opts.nextjs === false ? [] : [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
