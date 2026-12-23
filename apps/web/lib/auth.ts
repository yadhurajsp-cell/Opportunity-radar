import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createAuth } from "./auth-config";
import { db } from "./db";
import { env } from "./env";
import { deploymentOrigins, googleCredentials } from "./deployment-checks";
import { getMailer } from "./mailer";

export const auth = createAuth({
  db,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  extraOrigins: deploymentOrigins(process.env),
  google: googleCredentials(env),
  mailer: getMailer(),
  production: env.NODE_ENV === "production",
  signUpPerMinute: env.AUTH_SIGNUP_LIMIT_PER_MINUTE,
});

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Use at the top of any signed-in page or server action. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}

/**
 * Use at the top of every admin page and admin server action.
 *
 * Hiding the Admin link in the sidebar is not protection: the check has to happen on the server,
 * on every request, from the session — never from anything the browser sends. Someone who is not
 * an admin gets the same "not found" as a page that does not exist, so the admin area does not
 * announce itself.
 */
export async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.user.role !== "admin") notFound();
  return session.user;
}
