"use client";
// The Explore filters are a plain GET form, so they work without JavaScript. With JavaScript, ticking a box or
// changing a select applies at once (text search still waits for Enter or the button), and on small screens
// the filter rail opens as a sheet.
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Defaults the page assumes when a value is missing; left out of the address to keep it short. */
const DEFAULTS: Record<string, string> = { sort: "match", view: "list", where: "reach" };

export function cleanQuery(data: FormData) {
  const grouped = new Map<string, string[]>();
  for (const [k, v] of data.entries()) {
    const val = String(v).trim();
    if (!val || DEFAULTS[k] === val) continue;
    grouped.set(k, [...(grouped.get(k) ?? []), val]);
  }
  const q = new URLSearchParams();
  for (const [k, vals] of grouped) q.set(k, vals.join(","));
  return q.toString();
}

export const FORM_ID = "explore-form";

/** Applies the filters at once when a box, radio, select or date changes (text waits for Enter or the button). */
function autoApply(target: EventTarget | null) {
  const t = target as HTMLInputElement | HTMLSelectElement | null;
  if (!t) return;
  if (t.tagName === "SELECT" || ["checkbox", "radio", "date"].includes((t as HTMLInputElement).type))
    (document.getElementById(FORM_ID) as HTMLFormElement | null)?.requestSubmit();
}

/**
 * Wraps only the search bar. Filter inputs elsewhere on the page join it with form={FORM_ID}, so the results
 * (which hold their own Save forms) are never inside this form: forms can't be nested.
 */
export function ExploreForm({ children }: { children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      ref={form}
      id={FORM_ID}
      method="get"
      action="/explore"
      role="search"
      aria-label="Search and filter opportunities"
      aria-busy={pending}
      className={pending ? "opacity-80 transition-opacity" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        const q = cleanQuery(new FormData(e.currentTarget));
        start(() => router.push(q ? `/explore?${q}` : "/explore", { scroll: false }));
      }}
      onChange={(e) => autoApply(e.target)}
    >
      {children}
    </form>
  );
}

export function FilterRail({ activeCount, children }: { activeCount: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="explore-filters"
        className="funky-btn inline-flex items-center gap-2 rounded-md bg-surface-container-lowest px-3 py-2 text-label-lg font-semibold lg:hidden"
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        Filters{activeCount ? ` (${activeCount})` : ""}
      </button>
      {open ? <div className="fixed inset-0 z-40 bg-inverse-surface/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <aside
        id="explore-filters"
        aria-label="Filters"
        onChange={(e) => autoApply(e.target)}
        className={cn(
          "lg:sticky lg:top-gutter-lg lg:block lg:self-start",
          open
            ? "fixed inset-x-0 bottom-0 z-50 block max-h-[85vh] overflow-y-auto rounded-t-xl border-t-2 border-on-surface bg-surface p-gutter-lg lg:static lg:max-h-none lg:rounded-none lg:border-0 lg:p-0"
            : "hidden",
        )}
      >
        <div className="mb-2 flex justify-end lg:hidden">
          <button type="button" onClick={() => setOpen(false)} className="rounded-md p-2 hover:bg-surface-container" aria-label="Close filters">
            <X className="size-5" />
          </button>
        </div>
        {children}
        <button type="submit" form={FORM_ID} className="funky-btn mt-4 w-full rounded-md bg-primary px-4 py-2 text-label-lg font-semibold text-on-primary lg:hidden" onClick={() => setOpen(false)}>
          Show results
        </button>
      </aside>
    </>
  );
}
