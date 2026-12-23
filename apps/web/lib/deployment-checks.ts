/**
 * Mistakes that are fine on a laptop and must never reach a deployed site.
 *
 * Kept as a plain function, separate from `env.ts`, so every case can be tested rather than
 * read and hoped about.
 *
 * Two of the checks apply only to a *deployed* site. `next build` runs with NODE_ENV=production
 * on a developer's machine, and so does `pnpm start` when you check the production build or run
 * the browser tests. What these protect against is a real host, which is what "not localhost"
 * means here.
 */
export interface GoogleEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

/**
 * Google sign-in is on only when both halves are present.
 *
 * An empty value counts as absent: a platform that passes an unset variable through as "" would
 * otherwise switch the button on with no credentials behind it, and every attempt would fail
 * after the person had already left for Google.
 */
export function googleCredentials(env: GoogleEnv): { clientId: string; clientSecret: string } | undefined {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return undefined;
  return { clientId, clientSecret };
}

export interface DeploymentEnv extends GoogleEnv {
  NODE_ENV: string;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  AUTH_SIGNUP_LIMIT_PER_MINUTE: number;
  SMTP_URL?: string;
  /** Next sets this while building. */
  NEXT_PHASE?: string;
}

const PLACEHOLDER = /change-?me|example|secret123|^0+$/i;

export function isOnThisMachine(url: string): boolean {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return false;
  }
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname.endsWith(".localhost");
}

/** Returns the problems with this environment, in the order they should be fixed. Empty means fine. */
export function deploymentProblems(env: DeploymentEnv): string[] {
  const building = env.NEXT_PHASE?.includes("build") ?? false;
  const production = env.NODE_ENV === "production" && !building;
  const deployed = production && !isOnThisMachine(env.BETTER_AUTH_URL);
  const problems: string[] = [];

  if (production && PLACEHOLDER.test(env.BETTER_AUTH_SECRET)) {
    problems.push("BETTER_AUTH_SECRET still looks like the example value. Generate a new one: openssl rand -base64 48");
  }
  if (deployed && !env.BETTER_AUTH_URL.startsWith("https://")) {
    problems.push(
      `BETTER_AUTH_URL must be https on a deployed site (got ${env.BETTER_AUTH_URL}): sign-in cookies are only sent over a secure connection.`,
    );
  }
  if (deployed && !env.SMTP_URL) {
    problems.push("SMTP_URL is not set. Without a mail provider, password-reset emails fail silently and nobody can get back into their account.");
  }
  if (deployed && env.AUTH_SIGNUP_LIMIT_PER_MINUTE > 20) {
    problems.push("AUTH_SIGNUP_LIMIT_PER_MINUTE is raised for browser tests. Remove it before deploying.");
  }
  // Half-configured Google sign-in is worse than none: the button appears and then fails after
  // the person has already been sent to Google.
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (Boolean(id) !== Boolean(secret)) {
    problems.push(
      `Google sign-in needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET; only ${id ? "the id" : "the secret"} is set. Set the other, or remove both.`,
    );
  }
  return problems;
}

/**
 * The other addresses this same deployment legitimately answers on.
 *
 * Vercel gives every deployment its own generated address alongside the project's production
 * domain, and opening the site from the Vercel dashboard lands you on one of those. Signing in
 * or resetting a password there is refused with "Invalid origin" unless the address is trusted.
 *
 * These come from Vercel's own per-deployment variables, so a deployment trusts only itself.
 * A wildcard such as *.vercel.app would trust every site on the platform, which is why it is
 * not used. Duplicates are removed so the list stays readable in logs.
 */
export function deploymentOrigins(env: Record<string, string | undefined>): string[] {
  const hosts = [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL];
  const origins = hosts
    .filter((h): h is string => typeof h === "string" && h.length > 0)
    // Vercel gives a bare host; anything already carrying a scheme is left alone.
    .map((h) => (/^https?:\/\//.test(h) ? h : `https://${h}`));
  return [...new Set(origins)];
}
