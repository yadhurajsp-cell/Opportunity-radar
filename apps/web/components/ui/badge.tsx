import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Status is never shown by colour alone: every badge carries its text label.
// Match score (personal relevance) and verification (source checked) use different styles on purpose.
export const badgeVariants = cva("inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-label-sm font-semibold", {
  variants: {
    tone: {
      neutral: "border border-outline-variant bg-surface-container-lowest text-on-surface-variant font-medium",
      category: "bg-secondary-container text-on-secondary-container",
      match: "bg-surface-container-high font-mono font-medium text-on-surface",
      verified: "bg-success-container text-on-success-container",
      pending: "bg-warning-container text-on-warning-container",
      open: "bg-success-container text-on-success-container",
      closing: "bg-tertiary-container text-tertiary",
      closed: "bg-surface-container-highest text-on-surface-variant",
      changed: "bg-secondary-container text-on-secondary-container",
      unknown: "border border-dashed border-outline text-on-surface-variant font-mono font-medium",
      primary: "bg-primary text-on-primary",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

/** Small tilted mono label, e.g. "RADAR CHECK-IN" above a form title. */
export function Sticker({
  className,
  tone = "mint",
  tilt = "left",
  ...props
}: ComponentProps<"span"> & { tone?: "mint" | "amber" | "coral"; tilt?: "left" | "right" | "none" }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border-2 border-on-surface px-2.5 py-0.5 font-mono text-mono-sm uppercase",
        tone === "mint" && "bg-secondary-container text-on-secondary-container",
        tone === "amber" && "bg-warning-container text-on-warning-container",
        tone === "coral" && "bg-primary text-on-primary",
        tilt === "left" && "-rotate-2",
        tilt === "right" && "rotate-2",
        className,
      )}
      {...props}
    />
  );
}
