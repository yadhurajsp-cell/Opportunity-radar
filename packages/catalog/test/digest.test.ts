import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { digestAll, digestLog, loadUserForNotify, localParts, renderDigest, sendDigestIfDue, setTrackingStatus } from "../src";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
const DAY = 86_400_000;
// 08:30 and 09:30 in India (UTC+5:30) on 17 Dec 2026.
const BEFORE_9 = new Date("2026-12-17T03:00:00Z");
const AFTER_9 = new Date("2026-12-17T04:00:00Z");
let eventId = 0;

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
  await db.insert(s.user).values([
    { id: "asha", name: "Asha Rao", email: "asha@example.test" },
    { id: "quiet", name: "Quiet", email: "quiet@example.test" },
    { id: "optout", name: "Opt Out", email: "optout@example.test" },
  ]);
  await db.insert(s.notificationPref).values({ userId: "optout", emailDigest: false });
  const [e] = await db.insert(s.event).values({ title: "Agents <Hack> & Co" }).returning({ id: s.event.id });
  eventId = e!.id;
  await db.insert(s.eventDeadline).values({ eventId, type: "registration", label: "Registration closes", dueAt: new Date(AFTER_9.getTime() + 2 * DAY), timeKnown: true });
  await setTrackingStatus(db, "asha", eventId, "registered");
  await db.insert(s.notification).values({ userId: "asha", type: "new_match", eventId, title: "New match: Agents <Hack> & Co", body: "82% match", dedupeKey: "match:x", createdAt: new Date(AFTER_9.getTime() - 3600_000) });
});
afterAll(async () => {
  await conn.client.end();
});

const u = async (id: string) => (await loadUserForNotify(db, id))!;

describe("daily digest", () => {
  it("works out the person's local date and hour", () => {
    expect(localParts(AFTER_9, "Asia/Kolkata")).toEqual({ date: "2026-12-17", hour: 9 });
    expect(localParts(AFTER_9, "America/New_York")).toEqual({ date: "2026-12-16", hour: 23 });
  });

  it("waits for the person's hour, sends once that day, and skips people with nothing new or who opted out", async () => {
    const outbox: { to: string; subject: string; text: string; html?: string }[] = [];
    const mailer = { send: async (m: (typeof outbox)[number]) => void outbox.push(m) };
    expect(await sendDigestIfDue(db, await u("asha"), mailer, "http://localhost:3000", BEFORE_9)).toBe("not_due");
    expect(await digestAll(db, mailer, "http://localhost:3000", AFTER_9)).toMatchObject({ sent: 1, empty: 1, not_due: 1 });
    expect(await digestAll(db, mailer, "http://localhost:3000", new Date(AFTER_9.getTime() + 3600_000))).toMatchObject({ sent: 0, already_done: 2 });
    expect(outbox).toHaveLength(1);
    const [mail] = outbox;
    expect(mail!.to).toBe("asha@example.test");
    expect(mail!.subject).toBe("Your radar: 1 new, 1 deadline this week");
    expect(mail!.text).toContain("NEW MATCHES\n- New match: Agents <Hack> & Co (82% match)");
    expect(mail!.text).toContain(`http://localhost:3000/events/${eventId}`);
    expect(mail!.text).toContain("Change or turn off this email: http://localhost:3000/settings#notifications");
    expect(mail!.html).toContain("Agents &lt;Hack&gt; &amp; Co"); // titles from sources are escaped in HTML
    expect(mail!.html).not.toContain("<Hack>");
    expect((await digestLog(db, "quiet"))[0]!.status).toBe("empty");
  });

  it("tries again later if sending fails", async () => {
    await db.delete(s.emailLog);
    const broken = { send: async () => Promise.reject(new Error("SMTP down")) };
    const r = await digestAll(db, broken, "http://x", AFTER_9);
    expect(r.failed).toBe(1);
    expect(await digestLog(db, "asha")).toHaveLength(0); // claim released
    const ok: unknown[] = [];
    expect(await sendDigestIfDue(db, await u("asha"), { send: async (m) => void ok.push(m) }, "http://x", AFTER_9)).toBe("sent");
  });

  it("names sections plainly when there are only deadlines", () => {
    const r = renderDigest({ notes: [], deadlines: [{ eventId: 1, title: "X", label: "Paper deadline", when: "Jan 5" }] }, { name: "", timezone: "Asia/Kolkata" } as never, "http://x/");
    expect(r.subject).toBe("Your radar: 1 deadline this week");
    expect(r.text).toContain("Hi there,");
    expect(r.text).toContain("COMING UP THIS WEEK\n- Jan 5: Paper deadline, X\n  http://x/events/1");
  });
});
