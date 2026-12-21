"use client";
// Side-by-side review of two listings that may be the same opportunity. Nothing happens until a
// person chooses: the app never merges on its own.
import { useActionState } from "react";
import Link from "next/link";
import { mergeDuplicateAction, rejectDuplicateAction, undoMergeAction, type AdminResult } from "@/app/actions/admin";
import type { DuplicatePair, DuplicateSide } from "@radar/catalog";
import { Badge } from "@/components/ui/badge";
import { safeHref } from "@/components/events/event-card";

function Side({ side, other }: { side: DuplicateSide; other: DuplicateSide }) {
  const differs = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null);
  const row = (label: string, value: string | null, otherValue: string | null) => (
    <div className="flex flex-col gap-0.5">
      <dt className="font-mono text-mono-sm uppercase text-on-surface-variant">{label}</dt>
      <dd className={differs(value, otherValue) ? "text-body-md font-semibold text-tertiary" : "text-body-md"}>{value ?? "Not stated"}</dd>
    </div>
  );
  const when = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const prize = side.prizePoolAmount ? `${side.prizePoolCurrency ?? ""} ${Number(side.prizePoolAmount).toLocaleString("en-IN")}`.trim() : null;
  const otherPrize = other.prizePoolAmount ? `${other.prizePoolCurrency ?? ""} ${Number(other.prizePoolAmount).toLocaleString("en-IN")}`.trim() : null;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-[10px] border-2 border-outline-variant bg-surface-container-lowest p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link href={`/events/${side.id}`} className="text-title-sm font-semibold underline-offset-4 hover:underline">
          {side.title}
        </Link>
        {side.verified ? <Badge tone="verified">Verified</Badge> : null}
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {row("Organiser", side.organizer, other.organizer)}
        {row("City", side.city, other.city)}
        {row("Starts", when(side.startsAt), when(other.startsAt))}
        {row("Ends", when(side.endsAt), when(other.endsAt))}
        {row("Prize", prize, otherPrize)}
        {row("Description", side.description ? `${side.description.length} characters` : null, other.description ? `${other.description.length} characters` : null)}
      </dl>
      <div className="flex flex-col gap-1">
        <span className="font-mono text-mono-sm uppercase text-on-surface-variant">Listed on</span>
        {side.listings.length ? (
          <ul className="flex flex-col gap-1">
            {side.listings.map((l) => (
              <li key={l.url} className="min-w-0 text-body-sm">
                <a href={safeHref(l.url)} target="_blank" rel="noreferrer noopener" className="break-all underline underline-offset-4">
                  {l.sourceName}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-body-sm text-on-surface-variant">No listing recorded</span>
        )}
      </div>
      <p className="font-mono text-mono-sm text-on-surface-variant">
        Saved by {side.savedBy} {side.savedBy === 1 ? "person" : "people"}
      </p>
    </div>
  );
}

function Result({ state }: { state: AdminResult | null }) {
  if (!state) return null;
  return (
    <p role="status" className={state.ok ? "text-body-sm text-secondary" : "text-body-sm text-error"}>
      {state.message}
    </p>
  );
}

export function DuplicateReview({ pair }: { pair: DuplicatePair }) {
  const [mergeState, merge, merging] = useActionState<AdminResult | null, FormData>(mergeDuplicateAction, null);
  const [rejectState, reject, rejecting] = useActionState<AdminResult | null, FormData>(rejectDuplicateAction, null);
  const [a, b] = pair.events;
  const busy = merging || rejecting;

  return (
    <section className="funky-card flex flex-col gap-4 bg-surface p-4" aria-label={`Possible duplicate: ${a.title}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-sm font-semibold">
          {Math.round(pair.score * 100)}% alike — <span className="font-normal text-on-surface-variant">{pair.reason}</span>
        </h3>
        <span className="font-mono text-mono-sm text-on-surface-variant">Flagged {new Date(pair.createdAt).toISOString().slice(0, 10)}</span>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row">
        <Side side={a} other={b} />
        <Side side={b} other={a} />
      </div>

      <p className="text-body-sm text-on-surface-variant">
        Keeping one hides the other from every list and sends its page here. Nothing is deleted, and saves move across — a
        merge can be undone, but saves that moved stay moved.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <form action={merge}>
          <input type="hidden" name="pairId" value={pair.id} />
          <input type="hidden" name="keepId" value={a.id} />
          <button type="submit" disabled={busy} className="funky-btn rounded-md bg-primary px-3 py-1.5 text-label-lg font-semibold text-on-primary">
            {merging ? "Merging…" : "Keep the left one"}
          </button>
        </form>
        <form action={merge}>
          <input type="hidden" name="pairId" value={pair.id} />
          <input type="hidden" name="keepId" value={b.id} />
          <button type="submit" disabled={busy} className="funky-btn rounded-md bg-primary px-3 py-1.5 text-label-lg font-semibold text-on-primary">
            {merging ? "Merging…" : "Keep the right one"}
          </button>
        </form>
        <form action={reject}>
          <input type="hidden" name="pairId" value={pair.id} />
          <button type="submit" disabled={busy} className="funky-btn rounded-md bg-surface-container-lowest px-3 py-1.5 text-label-lg font-semibold">
            {rejecting ? "Saving…" : "Not duplicates"}
          </button>
        </form>
        <Result state={mergeState} />
        <Result state={rejectState} />
      </div>
    </section>
  );
}

export function UndoMerge({ pairId }: { pairId: number }) {
  const [state, action, pending] = useActionState<AdminResult | null, FormData>(undoMergeAction, null);
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="pairId" value={pairId} />
      <button type="submit" disabled={pending} className="funky-btn rounded-md bg-surface-container-lowest px-2.5 py-1 text-label-md font-semibold">
        {pending ? "Undoing…" : "Undo merge"}
      </button>
      <Result state={state} />
    </form>
  );
}
