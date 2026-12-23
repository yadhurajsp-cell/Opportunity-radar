"use client";

const LABEL = "Continue with Google";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form";
import { AuthDivider, GoogleButton } from "@/components/auth/google-button";
import { AuthHeading, PasswordInput } from "@/components/auth/password-input";

export function SignInForm({ google }: { google: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const reset = params.get("reset") === "1";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    setPending(false);
    if (error) {
      // Same message for unknown email and wrong password, so accounts can't be probed.
      setError("That email and password don't match an account.");
      return;
    }
    router.push("/home");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      {google ? (
        <>
          <GoogleButton label={LABEL} />
          <AuthDivider />
        </>
      ) : null}
      <AuthHeading sticker="Radar check-in" title="Sign in to your radar" subtitle="Your personalised AI/ML feed, saved opportunities and deadline reminders." />
      {reset ? <Alert tone="success">Password changed. Log in with your new password.</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      <Field id="email" label="Email">
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@university.edu" />
      </Field>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="password" className="text-label-md font-medium">
            Password
          </label>
          <Link href="/forgot-password" className="text-label-md text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <PasswordInput id="password" name="password" autoComplete="current-password" required placeholder="Enter your password" />
      </div>
      <Button type="submit" variant="solid" size="lg" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="border-t border-outline-variant pt-5 text-center text-body-md text-on-surface-variant">
        New to AI Opportunity Radar?{" "}
        <Link href="/sign-up" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
