"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form";
import { AuthHeading, PasswordInput } from "@/components/auth/password-input";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    await authClient.requestPasswordReset({
      email: String(form.get("email") ?? "").trim(),
      redirectTo: "/reset-password",
    });
    setPending(false);
    // Shown whether or not the email exists, so accounts can't be probed.
    setSent(true);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <AuthHeading sticker="Password reset" title="Reset your password" subtitle="We'll email you a link that works for 30 minutes." />
      {sent ? (
        <Alert tone="success">If an account uses that email, a reset link is on its way.</Alert>
      ) : (
        <>
          <Field id="email" label="Email">
            <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@university.edu" />
          </Field>
          <Button type="submit" variant="solid" size="lg" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </>
      )}
      <Link href="/sign-in" className="border-t border-outline-variant pt-5 text-center text-body-md font-semibold text-primary hover:underline">
        Back to log in
      </Link>
    </form>
  );
}
