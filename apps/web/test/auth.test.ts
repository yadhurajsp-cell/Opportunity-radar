import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { createAuth, type Auth } from "@/lib/auth-config";
import type { Mail } from "@/lib/mailer";

let conn: ReturnType<typeof createDb>;
let auth: Auth;
const outbox: Mail[] = [];
const BASE = "http://localhost:3000";

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  auth = createAuth({
    db: conn.db,
    secret: "test-secret-test-secret-test-secret-1234",
    baseURL: BASE,
    mailer: { send: async (m) => void outbox.push(m) },
    production: false,
    nextjs: false,
  });
});
afterAll(async () => {
  await conn.client.end();
});

const PASSWORD = "correct-horse-battery";

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  return auth.api.signUpEmail({ body: { name: "Asha Test", email, password: PASSWORD, ...extra } as never });
}

async function signInCookie(email: string, password = PASSWORD) {
  const res = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  return { status: res.status, cookie: res.headers.get("set-cookie") ?? "" };
}

describe("sign up", () => {
  it("creates an account with the 'user' role", async () => {
    const res = await signUp("asha@example.test");
    expect(res.user.email).toBe("asha@example.test");
    const [row] = await conn.db.select().from(schema.user).where(eq(schema.user.email, "asha@example.test"));
    expect(row?.role).toBe("user");
  });

  it("ignores an attempt to sign up as admin", async () => {
    await signUp("sneaky@example.test", { role: "admin" }).catch(() => undefined);
    const [row] = await conn.db.select().from(schema.user).where(eq(schema.user.email, "sneaky@example.test"));
    // Either the request was refused, or the account exists as a normal user. Never admin.
    expect(row?.role ?? "user").toBe("user");
  });

  it("rejects a duplicate email", async () => {
    await expect(signUp("asha@example.test")).rejects.toThrow();
  });

  it("rejects a password shorter than 10 characters", async () => {
    await expect(
      auth.api.signUpEmail({ body: { name: "Short", email: "short@example.test", password: "abc123" } }),
    ).rejects.toThrow();
  });

  it("stores a hash, never the plain password", async () => {
    const [u] = await conn.db.select().from(schema.user).where(eq(schema.user.email, "asha@example.test"));
    const [acc] = await conn.db.select().from(schema.account).where(eq(schema.account.userId, u!.id));
    expect(acc?.password).toBeTruthy();
    expect(acc?.password).not.toContain(PASSWORD);
  });
});

describe("sign in and sessions", () => {
  it("signs in with the right password and returns a session cookie", async () => {
    const { status, cookie } = await signInCookie("asha@example.test");
    expect(status).toBe(200);
    expect(cookie).toContain("session_token");
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.email).toBe("asha@example.test");
  });

  it("refuses a wrong password", async () => {
    const { status } = await signInCookie("asha@example.test", "wrong-password-123");
    expect(status).toBe(401);
  });

  it("has no session without a cookie", async () => {
    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
  });

  it("ends the session on sign out", async () => {
    const { cookie } = await signInCookie("asha@example.test");
    await auth.api.signOut({ headers: new Headers({ cookie }) });
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
  });

  it("keeps two users' sessions separate", async () => {
    await signUp("ravi@example.test");
    const a = await signInCookie("asha@example.test");
    const b = await signInCookie("ravi@example.test");
    const sa = await auth.api.getSession({ headers: new Headers({ cookie: a.cookie }) });
    const sb = await auth.api.getSession({ headers: new Headers({ cookie: b.cookie }) });
    expect(sa?.user.email).toBe("asha@example.test");
    expect(sb?.user.email).toBe("ravi@example.test");
  });
});

describe("password reset", () => {
  it("emails a link, accepts the new password and revokes old sessions", async () => {
    const before = await signInCookie("asha@example.test");
    outbox.length = 0;

    await auth.api.requestPasswordReset({ body: { email: "asha@example.test", redirectTo: "/reset-password" } });
    expect(outbox).toHaveLength(1);
    const link = outbox[0]!.text.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
    const token = new URL(link!).pathname.split("/").pop()!;

    await auth.api.resetPassword({ body: { token, newPassword: "a-brand-new-password" } });

    expect((await signInCookie("asha@example.test")).status).toBe(401);
    expect((await signInCookie("asha@example.test", "a-brand-new-password")).status).toBe(200);
    expect(await auth.api.getSession({ headers: new Headers({ cookie: before.cookie }) })).toBeNull();
  });

  it("sends nothing for an unknown email and doesn't reveal that it's unknown", async () => {
    outbox.length = 0;
    const res = await auth.api.requestPasswordReset({ body: { email: "nobody@example.test", redirectTo: "/reset-password" } });
    expect(res.status).toBe(true);
    expect(outbox).toHaveLength(0);
  });

  it("refuses a made-up token", async () => {
    await expect(auth.api.resetPassword({ body: { token: "not-a-real-token", newPassword: "another-password-1" } })).rejects.toThrow();
  });
});

