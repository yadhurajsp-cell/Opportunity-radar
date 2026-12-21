"use client";
// A private note on a tracked opportunity (team mates, ideas, what to submit). Only the owner sees it.
import { useActionState } from "react";
import { saveNoteAction, type TrackState } from "@/app/actions/tracking";

export function NoteForm({ eventId, note }: { eventId: number; note: string | null }) {
  const [state, action, pending] = useActionState<TrackState, FormData>(saveNoteAction, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="eventId" value={eventId} />
      <label htmlFor={`note-${eventId}`} className="text-label-lg font-semibold">
        Your private note
      </label>
      <textarea
        id={`note-${eventId}`}
        name="note"
        defaultValue={note ?? ""}
        maxLength={1000}
        rows={4}
        placeholder="Team mates, ideas, what to submit… Only you can see this."
        className="rounded-md border-2 border-outline-variant bg-surface px-3 py-2 text-body-md focus-visible:border-on-surface focus-visible:outline-none"
      />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="funky-btn rounded-md bg-surface-container-lowest px-3 py-1.5 text-label-lg font-semibold">
          {pending ? "Saving…" : "Save note"}
        </button>
        <span role="status" className={state?.ok ? "text-body-sm text-secondary" : "text-body-sm text-error"}>
          {state ? (state.ok ? state.message : state.error) : ""}
        </span>
      </div>
    </form>
  );
}
