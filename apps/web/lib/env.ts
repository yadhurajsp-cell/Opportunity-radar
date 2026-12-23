import "server-only";
import { z } from "zod";
import { deploymentProblems } from "./deployment-checks";

// Validated once at startup. Secrets live only on the server.
const schema = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  // Optional here, resolved below: on Vercel the address is only known after the project exists,
  // so requiring it would make the very first deploy impossible.
  BETTER_AUTH_URL: z.string().url().optional(),
  // Only raised for automated browser tests, which create many accounts quickly.
  AUTH_SIGNUP_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(5),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Optional on a laptop, where emails print to the console. Required on a deployed site.
  SMTP_URL: z.string().optional(),
  // Google sign-in. Both or neither: one alone is a half-finished setup, so it is rejected below.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
});

const parsed = schema.parse(process.env);
const building = process.env.NEXT_PHASE?.includes("build") ?? false;

/**
 * The address this site is served at. Sign-in cookies are bound to it, so it has to be right.
 *
 * Set BETTER_AUTH_URL yourself once you have a custom domain. Until then, Vercel supplies the
 * project's stable production domain, which is what makes a first deploy possible: you cannot
 * paste in an address that does not exist yet.
 *
 * VERCEL_PROJECT_PRODUCTION_URL is used rather than VERCEL_URL because the latter changes with
 * every deployment, which would sign everybody out each time.
 */
function resolveAuthUrl(): string {
  if (parsed.BETTER_AUTH_URL) return parsed.BETTER_AUTH_URL;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  // Nothing is served during a build, so a placeholder is safe and keeps the build from failing
  // before the address is known. At run time a missing address is a real problem, so it throws.
  if (building) return "http://localhost:3000";
  throw new Error(
    "BETTER_AUTH_URL is not set and no Vercel production domain was found. Set BETTER_AUTH_URL to the address this site is served at, e.g. https://your-project.vercel.app",
  );
}

const resolved = { ...parsed, BETTER_AUTH_URL: resolveAuthUrl() };

const problems = deploymentProblems({ ...resolved, NEXT_PHASE: process.env.NEXT_PHASE });
if (problems.length) throw new Error(problems.join("\n"));

export const env = resolved;
