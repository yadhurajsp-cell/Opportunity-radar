"use client";
import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";
import type { FormState } from "@/app/actions/preferences";
import { Button } from "@/components/ui/button";
import { Alert, controlClass } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export function SubmitButton({
  children,
  pendingText = "Saving…",
  variant = "primary",
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: "primary" | "solid" | "outline";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending}>
      {pending ? pendingText : children}
    </Button>
  );
}

export function FormResult({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.ok && state.message) return <Alert tone="success">{state.message}</Alert>;
  return null;
}

/**
 * A set of choices backed by real checkboxes, so it works with forms and keyboards.
 * "chips": compact toggle pills (topics). "checks": a grid of ticked rows (categories, formats).
 */
export function ChipGroup({
  legend,
  hint,
  name,
  options,
  selected,
  look = "chips",
}: {
  legend: string;
  hint?: string;
  name: string;
  options: { value: string; label: string }[];
  selected: string[];
  look?: "chips" | "checks";
}) {
  return (
    <fieldset>
      <legend className="text-title-sm font-semibold">{legend}</legend>
      {hint ? <p className="mt-0.5 text-body-sm text-on-surface-variant">{hint}</p> : null}
      <div className={cn("mt-3", look === "chips" ? "flex flex-wrap gap-2" : "grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3")}>
        {options.map((o) =>
          look === "chips" ? (
            <label key={o.value} className="cursor-pointer">
              <input type="checkbox" name={name} value={o.value} defaultChecked={selected.includes(o.value)} className="peer sr-only" />
              <span
                className={cn(
                  "inline-flex select-none items-center rounded-[6px] border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-label-lg text-on-surface-variant transition-colors",
                  "hover:border-on-surface-variant",
                  "peer-checked:border-on-surface peer-checked:bg-secondary-container peer-checked:font-semibold peer-checked:text-on-secondary-container",
                  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                )}
              >
                {o.label}
              </span>
            </label>
          ) : (
            <label key={o.value} className="flex cursor-pointer items-center gap-2.5 text-body-md">
              <input type="checkbox" name={name} value={o.value} defaultChecked={selected.includes(o.value)} className="peer sr-only" />
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-outline text-transparent",
                  "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary",
                  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                )}
                aria-hidden="true"
              >
                <Check className="size-3.5" strokeWidth={3} />
              </span>
              {o.label}
            </label>
          ),
        )}
      </div>
    </fieldset>
  );
}

/** A labelled on/off row backed by a checkbox. */
export function ToggleRow({ name, label, description, defaultChecked }: { name: string; label: string; description: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-outline text-transparent",
          "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
        )}
        aria-hidden="true"
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      <span>
        <span className="block text-title-sm font-semibold">{label}</span>
        <span className="block text-body-sm text-on-surface-variant">{description}</span>
      </span>
    </label>
  );
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(controlClass, "pr-8", className)} {...props} />;
}
