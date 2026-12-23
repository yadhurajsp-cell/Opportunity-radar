"use client";

const LABEL = "Sign up with Google";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form";
import { AuthDivider, GoogleButton } from "@/components/auth/google-button";
import { AuthHeading, PasswordInput } from "@/components/auth/password-input";

const PASSWORD_MIN = 10;

export function SignUpForm({ google }: { google: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (password.length < PASSWORD_MIN) {
      setError(`Use at least ${PASSWORD_MIN} characters for your password.`);
      return;
    }
    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email({ name, email, password });
    setPending(false);
    if (error) {
      setError(error.message ?? "Couldn't create your account. Try again.");
      return;
    }
    router.push("/onboarding");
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
      <AuthHeading
        sticker="Join the radar"
        title="Create your radar account"
        subtitle="Start discovering hackathons, workshops and AI research matched to your profile."
      />
      {error ? <Alert>{error}</Alert> : null}
      <Field id="name" label="Name">
        <Input id="name" name="name" autoComplete="name" required maxLength={100} placeholder="Your full name" />
      </Field>
      <Field id="email" label="Email">
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@university.edu" />
      </Field>
      <Field id="password" label="Password" hint={`At least ${PASSWORD_MIN} characters.`}>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={PASSWORD_MIN} placeholder={`Minimum ${PASSWORD_MIN} characters`} />
      </Field>
      <Button type="submit" variant="solid" size="lg" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="border-t border-outline-variant pt-5 text-center text-body-md text-on-surface-variant">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
