"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/form";

/** Password field with a show/hide toggle. */
export function PasswordInput(props: React.ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-on-surface-variant hover:text-primary"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
      >
        {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function AuthHeading({ sticker, title, subtitle }: { sticker: string; title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex w-fit -rotate-1 items-center rounded-full border-2 border-on-surface bg-secondary-container px-2.5 py-0.5 font-mono text-mono-sm uppercase text-on-secondary-container">
        {sticker}
      </span>
      <h1 className="text-headline-md font-semibold">{title}</h1>
      {subtitle ? <p className="text-body-md text-on-surface-variant">{subtitle}</p> : null}
    </div>
  );
}
