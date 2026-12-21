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
export interface DeploymentEnv {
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
  return problems;
}
