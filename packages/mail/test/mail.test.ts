import { describe, expect, it } from "vitest";
import { createMailer, redactSmtpUrl } from "../src";

describe("mailer", () => {
  it("uses SMTP when SMTP_URL is set, with the configured sender", async () => {
    const sent: unknown[] = [];
    let usedUrl = "";
    const fake = ((url: string) => {
      usedUrl = url;
      return { sendMail: async (m: unknown) => void sent.push(m) };
    }) as never;
    const m = createMailer({ SMTP_URL: "smtps://me%40gmail.com:app-pass@smtp.gmail.com:465", MAIL_FROM: "Radar <me@gmail.com>" }, fake);
    expect(m.kind).toBe("smtp");
    await m.send({ to: "a@example.test", subject: "Hi", text: "Hello" });
    expect(usedUrl).toBe("smtps://me%40gmail.com:app-pass@smtp.gmail.com:465");
    expect(sent).toEqual([{ from: "Radar <me@gmail.com>", to: "a@example.test", subject: "Hi", text: "Hello", html: undefined }]);
  });

  it("prints in development, refuses in production, and rejects odd URLs", async () => {
    expect(createMailer({}).kind).toBe("console");
    const prod = createMailer({ NODE_ENV: "production" });
    expect(prod.kind).toBe("disabled");
    await expect(prod.send({ to: "a", subject: "b", text: "c" })).rejects.toThrow(/SMTP_URL/);
    expect(() => createMailer({ SMTP_URL: "http://example.test" })).toThrow(/smtp:\/\//);
  });

  it("never shows the SMTP password in logs", () => {
    expect(redactSmtpUrl("smtps://me%40gmail.com:app-pass@smtp.gmail.com:465")).toBe("smtps://me%40gmail.com:•••@smtp.gmail.com:465");
  });
});
