"use client";
// Save an opportunity, change its status, or stop tracking it. Plain forms underneath (they work before the page's
// JavaScript loads); with JavaScript the new status shows at once while it saves.
import { useActionState, useOptimistic, useRef, useTransition } from "react";
import { Bookmark, BookmarkCheck, Loader2, X } from "lucide-react";
import { setStatusAction, untrackAction, type TrackState } from "@/app/actions/tracking";
import { STATUS_LABELS, TRACK_STATUSES, type TrackStatus } from "@/lib/tracking/statuses";
import { cn } from "@/lib/utils";

export function TrackControl({ eventId, status, title, size = "md" }: { eventId: number; status: TrackStatus | null; title: string; size?: "sm" | "md" }) {
  const [state, setAction, settingPending] = useActionState<TrackState, FormData>(setStatusAction, null);
  const [removeState, removeAction, removing] = useActionState<TrackState, FormData>(untrackAction, null);
  const [shown, setShown] = useOptimistic<TrackStatus | null>(status);
  const [, start] = useTransition();
  const selectForm = useRef<HTMLFormElement>(null);
  const busy = settingPending || removing;
  const error = (state && !state.ok && state.error) || (removeState && !removeState.ok && removeState.error) || null;
  const h = size === "sm" ? "h-8 text-label-md" : "h-10 text-label-lg";

  if (!shown) {
    return (
      <div className="flex flex-col items-start gap-1">
        <form
          action={(fd) => {
            start(() => {
              setShown("saved");
              setAction(fd);
            });
          }}
        >
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="status" value="saved" />
          <button
            type="submit"
            disabled={busy}
            className={cn("funky-btn inline-flex items-center gap-1.5 rounded-md bg-surface-container-lowest px-3 font-semibold", h)}
            aria-label={`Save ${title}`}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Bookmark className="size-4" aria-hidden="true" />}
            Save
          </button>
        </form>
        {error ? <p role="alert" className="text-body-sm text-error">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-1.5">
        <form
          ref={selectForm}
          action={(fd) => {
            start(() => {
              setShown(fd.get("status") as TrackStatus);
              setAction(fd);
            });
          }}
        >
          <input type="hidden" name="eventId" value={eventId} />
          <label className="relative inline-flex items-center">
            <span className="sr-only">Status for {title}</span>
            <BookmarkCheck className="pointer-events-none absolute left-2 size-4 text-on-secondary-container" aria-hidden="true" />
            <select
              name="status"
              value={shown}
              onChange={(e) => {
                const fd = new FormData(selectForm.current!);
                fd.set("status", e.target.value);
                start(() => {
                  setShown(e.target.value as TrackStatus);
                  setAction(fd);
                });
              }}
              className={cn("rounded-md border-2 border-on-surface bg-secondary-container pl-7 pr-2 font-semibold text-on-secondary-container", h)}
            >
              {TRACK_STATUSES.map((t) => (
                <option key={t} value={t}>
                  {STATUS_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <noscript>
            <button type="submit" className="ml-1 underline">
              Update
            </button>
          </noscript>
        </form>
        <form
          action={(fd) => {
            start(() => {
              setShown(null);
              removeAction(fd);
            });
          }}
        >
          <input type="hidden" name="eventId" value={eventId} />
          <button
            type="submit"
            disabled={busy}
            className={cn("inline-flex items-center justify-center rounded-md border-2 border-outline-variant px-2 text-on-surface-variant hover:border-on-surface hover:text-on-surface", h)}
            aria-label={`Stop tracking ${title}`}
            title="Stop tracking"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
          </button>
        </form>
      </div>
      {error ? <p role="alert" className="text-body-sm text-error">{error}</p> : null}
    </div>
  );
}
