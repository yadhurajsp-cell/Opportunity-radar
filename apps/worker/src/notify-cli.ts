// CLI: create notifications now, and send any digest that is due.
//   pnpm notify
import { createDb } from "@radar/db";
import { digestAll, notifyAll } from "@radar/catalog";
import { createMailer, redactSmtpUrl } from "@radar/mail";
import { DATABASE_URL } from "./env";

const appUrl = process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000";
const mailer = createMailer(process.env);
const { db, client } = createDb(DATABASE_URL, { max: 2 });
try {
  const n = await notifyAll(db, new Date(), (m) => console.log(m));
  console.log(`Notifications: ${n.newMatches} new match, ${n.deadlines} deadline, ${n.changes} change (for ${n.users} users)`);
  const d = await digestAll(db, mailer, appUrl, new Date(), (m) => console.log(m));
  console.log(
    `Digest emails (${mailer.kind === "smtp" ? `SMTP ${redactSmtpUrl(process.env.SMTP_URL!)}` : "printed to this console, no SMTP_URL set"}): ` +
      `${d.sent} sent, ${d.empty} nothing to say, ${d.already_done} already sent today, ${d.not_due} not due yet, ${d.failed} failed`,
  );
} finally {
  await client.end();
}
