// Email now comes from @radar/mail (shared with the worker's daily digest). Set SMTP_URL to send real email.
import { createMailer, type Mail } from "@radar/mail";

export type { Mail };
/** All the auth code needs: something that sends. */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function getMailer(): Mailer {
  return createMailer(process.env);
}
