import { cn } from "@/lib/utils";

/** Scrolling ticker strip. Content is repeated twice so the loop is seamless; it pauses on hover
 *  and stops for people who prefer reduced motion. Screen readers get the text once. */
export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const line = items.join("  ///  ") + "  ///  ";
  return (
    <div className={cn("overflow-hidden border-y-2 border-on-surface bg-inverse-surface py-1.5 text-inverse-on-surface", className)}>
      <span className="sr-only">{items.join(". ")}</span>
      <div className="marquee-track font-mono text-mono-sm uppercase tracking-wide" aria-hidden="true">
        <span className="whitespace-pre px-2">{line}</span>
        <span className="whitespace-pre px-2">{line}</span>
      </div>
    </div>
  );
}
