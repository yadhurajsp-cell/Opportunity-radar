import Link from "next/link";
import { Radar } from "lucide-react";

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 font-headline font-semibold text-on-surface">
      <span className="flex size-8 items-center justify-center rounded-[8px] border-2 border-on-surface bg-primary text-on-primary shadow-[2px_2px_0_0_var(--color-on-surface)]">
        <Radar className="size-[18px]" aria-hidden="true" />
      </span>
      <span className={compact ? "sr-only sm:not-sr-only whitespace-nowrap" : "whitespace-nowrap"}>AI Opportunity Radar</span>
    </Link>
  );
}
