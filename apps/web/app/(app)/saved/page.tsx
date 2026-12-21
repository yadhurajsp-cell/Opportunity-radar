import type { Metadata } from "next";
import Link from "next/link";
import { NotebookPen, Search } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { getTrackedCards } from "@/lib/tracking/dashboard";
import { trackedCounts } from "@/lib/tracking/data";
import { STATUS_LABELS, TRACK_STATUSES, type TrackStatus } from "@/lib/tracking/statuses";
import type { EventCard as Card } from "@/lib/events/queries";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card as Panel, CardBody, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EventCard } from "@/components/events/event-card";
import { NoteForm } from "@/components/tracking/note-form";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Saved" };

const SORTS = { deadline: "Nearest deadline", updated: "Recently updated", status: "Status", match: "Best match" } as const;
type Sort = keyof typeof SORTS;

function href(p: { status?: string; q?: string; sort?: string }) {
  const q = new URLSearchParams();
  if (p.status && p.status !== "all") q.set("status", p.status);
  if (p.q) q.set("q", p.q);
  if (p.sort && p.sort !== "deadline") q.set("sort", p.sort);
  const s = q.toString();
  return s ? `/saved?${s}` : "/saved";
}

function sortCards(cards: Card[], sort: Sort) {
  const dl = (c: Card) => (c.open && c.nextDeadline ? c.nextDeadline.dueAt.getTime() : Infinity);
  const out = [...cards];
  if (sort === "deadline") return out.sort((a, b) => Number(b.open) - Number(a.open) || dl(a) - dl(b));
  if (sort === "updated") return out.sort((a, b) => (b.tracking?.updatedAt.getTime() ?? 0) - (a.tracking?.updatedAt.getTime() ?? 0));
  if (sort === "status") return out.sort((a, b) => TRACK_STATUSES.indexOf(a.tracking!.status) - TRACK_STATUSES.indexOf(b.tracking!.status) || dl(a) - dl(b));
  return out.sort((a, b) => b.match.score - a.match.score);
}

export default async function SavedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = (TRACK_STATUSES as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as TrackStatus) : "all";
  const q = one(sp.q).trim().slice(0, 100);
  const sort: Sort = one(sp.sort) in SORTS ? (one(sp.sort) as Sort) : "deadline";

  const prefs = await getPreferences(db, user.id);
  const now = new Date();
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const [cards, counts] = await Promise.all([
    getTrackedCards(
      db,
      { topicIds: prefs.topicIds, categoryIds: prefs.categoryIds, formats: prefs.formats, educationLevel: prefs.profile?.educationLevel ?? null, locations: prefs.locations, userId: user.id },
      now,
    ),
    trackedCounts(db, user.id),
  ]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sortCards(
    cards.filter(
      (c) =>
        (status === "all" || c.tracking?.status === status) &&
        words.every((w) => [c.title, c.organizer, c.tracking?.note, c.summary].some((t) => t?.toLowerCase().includes(w))),
    ),
    sort,
  );

  return (
    <>
      <PageHeader title="Saved" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <section className="funky-card flex flex-col gap-3 rounded-md bg-surface-container-lowest p-gutter-md">
          <form method="get" action="/saved" className="flex flex-col gap-3 md:flex-row md:items-center">
            {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
            <label className="relative flex-1">
              <span className="sr-only">Search your saved opportunities</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-on-surface-variant" aria-hidden="true" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search your saved opportunities and notes"
                className="h-11 w-full rounded-md border-2 border-on-surface bg-surface pl-10 pr-3 text-body-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
            <label className="flex items-center gap-2 text-label-lg">
              <span className="text-on-surface-variant">Sort</span>
              <select name="sort" defaultValue={sort} className="h-11 rounded-md border-2 border-on-surface bg-surface px-2 text-body-md">
                {Object.entries(SORTS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="funky-btn h-11 rounded-md bg-primary px-4 text-label-lg font-semibold text-on-primary">
              Apply
            </button>
          </form>
          <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
            {(["all", ...TRACK_STATUSES] as const).map((st) => {
              const n = st === "all" ? counts.total : counts[st];
              const active = status === st;
              return (
                <Link
                  key={st}
                  href={href({ status: st, q, sort })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full border-2 px-3 py-1 text-label-md font-semibold",
                    active ? "border-on-surface bg-secondary-container text-on-secondary-container" : "border-outline-variant hover:border-on-surface",
                    !n && !active && "text-on-surface-variant",
                  )}
                >
                  {st === "all" ? "All" : STATUS_LABELS[st]} ({n})
                </Link>
              );
            })}
          </nav>
        </section>

        {!counts.total ? (
          <Panel>
            <CardBody>
              <EmptyState title="Nothing saved yet" body="Press Save on any opportunity in Home or Explore to track it here, with its deadlines." />
              <div className="mt-3 text-center">
                <Link href="/explore" className="text-label-lg font-semibold text-primary hover:underline">
                  Go to Explore
                </Link>
              </div>
            </CardBody>
          </Panel>
        ) : shown.length ? (
          <div className="grid gap-gutter-lg md:grid-cols-2 xl:grid-cols-3">
            {shown.map((e) => (
              <div key={e.id} className="flex flex-col gap-2">
                {!e.open ? (
                  <Badge tone="closed" className="w-fit">
                    Closed
                  </Badge>
                ) : null}
                <EventCard e={e} timeZone={tz} now={now} />
                {/* Private note, right here: open to add or edit. */}
                <details className="group rounded-md border-2 border-dashed border-outline-variant bg-surface-container-lowest px-3 py-2" open={false}>
                  <summary className="cursor-pointer list-none">
                    <span className="flex items-center gap-1.5 text-label-lg font-semibold text-primary">
                      <NotebookPen className="size-4" aria-hidden="true" />
                      {e.tracking?.note ? "Your note" : "Add a private note"}
                      <span className="sr-only"> for {e.title}</span>
                      <span className="ml-auto text-label-md font-normal text-on-surface-variant group-open:hidden">{e.tracking?.note ? "Edit" : ""}</span>
                    </span>
                    {/* The note itself stays readable while the editor is closed. */}
                    {e.tracking?.note ? <span className="mt-1 block whitespace-pre-line text-body-sm text-on-surface group-open:hidden">{e.tracking.note}</span> : null}
                  </summary>
                  <div className="mt-2">
                    <NoteForm eventId={e.id} note={e.tracking?.note ?? null} />
                  </div>
                </details>
              </div>
            ))}
          </div>
        ) : (
          <Panel>
            <CardBody>
              <EmptyState
                title={q ? "Nothing matches that search" : "No opportunities in this stage"}
                body={q ? "Try another word, or clear the search." : "Pick another status, or explore new opportunities."}
              />
            </CardBody>
          </Panel>
        )}
      </div>
    </>
  );
}
