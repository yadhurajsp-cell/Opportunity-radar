// Sending email, for password resets (web) and the daily digest (worker).
//   SMTP_URL set  → sends through that SMTP server (any provider: Gmail with an app password, Brevo, SES, …)
//   not set       → in development, prints the email to the console; in production, refuses (so reset links
//                   never end up in logs).
import nodemailer from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  readonly kind: "smtp" | "console" | "disabled";
  send(mail: Mail): Promise<void>;
}

type Env = Record<string, string | undefined>;

export const consoleMailer: Mailer = {
  kind: "console",
  async send(mail) {
    console.info(`\n[dev mail] To: ${mail.to}\n[dev mail] Subject: ${mail.subject}\n${mail.text}\n`);
  },
};

/** Hides the password in an SMTP URL, for log lines. */
export function redactSmtpUrl(url: string) {
  return url.replace(/(\/\/[^:/@]+:)[^@]*@/, "$1•••@");
}

export function createMailer(env: Env = process.env, transportFactory = nodemailer.createTransport): Mailer {
  const url = env.SMTP_URL?.trim();
  if (url) {
    if (!/^smtps?:\/\//.test(url)) throw new Error("SMTP_URL must start with smtp:// or smtps:// (see .env.example).");
    const from = env.MAIL_FROM?.trim() || "AI Opportunity Radar <no-reply@localhost>";
    const transport = transportFactory(url);
    return {
      kind: "smtp",
      async send(mail) {
        await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
      },
    };
  }
  if (env.NODE_ENV === "production") {
    return {
      kind: "disabled",
      async send() {
        throw new Error("No email provider configured. Set SMTP_URL in the environment.");
      },
    };
  }
  return consoleMailer;
}
