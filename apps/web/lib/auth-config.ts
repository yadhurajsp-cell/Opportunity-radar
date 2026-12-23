import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import type { Database } from "@radar/db";
import { schema } from "@radar/db";
import type { Mailer } from "./mailer";

export const PASSWORD_MIN = 10;

/** Builds the auth server. Kept as a factory so tests can point it at a test database. */
export function createAuth(opts: {
  db: Database;
  secret: string;
  baseURL: string;
  mailer: Mailer;
  production: boolean;
  nextjs?: boolean;
  signUpPerMinute?: number;
  /** Extra addresses this site is legitimately reached at, besides baseURL. */
  extraOrigins?: string[];
  /** Google sign-in, when the project has OAuth credentials. Omit it and only email works. */
  google?: { clientId: string; clientSecret: string };
}) {
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    // Sign-in, sign-up and password reset are refused from any other origin, which is what stops
    // another site driving them on a visitor's behalf. baseURL alone is not enough on Vercel:
    // every deployment also answers on its own generated address, and a request arriving there
    // is rejected as an invalid origin unless it is named here.
    trustedOrigins: [opts.baseURL, ...(opts.extraOrigins ?? [])].filter(Boolean),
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
    ...(opts.google
      ? {
          socialProviders: {
            google: { clientId: opts.google.clientId, clientSecret: opts.google.clientSecret },
          },
          account: {
            accountLinking: {
              // Someone who signed up with a password and later uses Google with the same
              // address gets their existing account, not a second one. Google is trusted for
              // this because it verifies the address itself; without that, anyone who could
              // make a provider say "this is their email" could walk into the account.
              enabled: true,
              trustedProviders: ["google" as const],
            },
          },
        }
      : {}),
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
