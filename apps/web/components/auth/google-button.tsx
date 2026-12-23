"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Alert } from "@/components/ui/form";

/**
 * Sends the person to Google and back.
 *
 * It is rendered only when the server has Google credentials, so there is no button that leads
 * to a dead end. The mark below is drawn inline rather than loaded from Google's servers: the
 * site's Content Security Policy allows images from this origin only, and an external logo
 * would simply not appear.
 */
export function GoogleButton({ label = "Continue with Google" }: { label?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.social({
      provider: "google",
      // Where Google sends them back to. Home prompts anyone who hasn't finished setup.
      callbackURL: "/home",
      errorCallbackURL: "/sign-in?social=failed",
    });
    // Reached only if the redirect never happened; otherwise the page has already left.
    if (error) {
      setPending(false);
      setError("Google sign-in couldn't start. Try again, or use your email and password.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <Alert>{error}</Alert> : null}
      <button
        type="button"
        onClick={go}
        disabled={pending}
        className="funky-btn flex w-full items-center justify-center gap-3 rounded-md bg-surface-container-lowest px-4 py-3 text-label-lg font-semibold disabled:opacity-60"
      >
        <svg aria-hidden viewBox="0 0 48 48" className="size-5 shrink-0">
          <path
            fill="#4285F4"
            d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
          />
          <path
            fill="#34A853"
            d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
          />
          <path fill="#FBBC05" d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34A21.99 21.99 0 0 0 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z" />
          <path
            fill="#EA4335"
            d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
          />
        </svg>
        {pending ? "Taking you to Google…" : label}
      </button>
    </div>
  );
}

/** A line with the word "or" across it, between the Google button and the email form. */
export function AuthDivider() {
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <span className="h-0.5 flex-1 bg-outline-variant" />
      <span className="text-label-md text-on-surface-variant">or</span>
      <span className="h-0.5 flex-1 bg-outline-variant" />
    </div>
  );
}
