"use server";
// Tracking actions. The user always comes from the session, never from the form; inputs are validated here.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { removeTracking, saveTrackingNote, setTrackingStatus, TRACK_STATUSES, TrackingError } from "@/lib/tracking/data";

export type TrackState = { ok: boolean; error?: string; message?: string; at?: number } | null;

const eventId = z.coerce.number().int().positive();
const statusSchema = z.object({ eventId, status: z.enum(TRACK_STATUSES) });

function refresh(id: number) {
  for (const p of ["/home", "/explore", "/saved", "/map", `/events/${id}`]) revalidatePath(p);
  revalidatePath("/", "layout"); // sidebar count
}

function fail(e: unknown): TrackState {
  if (e instanceof TrackingError) return { ok: false, error: e.message, at: Date.now() };
  if (e instanceof z.ZodError) return { ok: false, error: "That request didn't look right. Reload and try again.", at: Date.now() };
  console.error(e);
  return { ok: false, error: "Couldn't save that. Try again.", at: Date.now() };
}

export async function setStatusAction(_prev: TrackState, form: FormData): Promise<TrackState> {
  const user = await requireUser();
  try {
    const input = statusSchema.parse({ eventId: form.get("eventId"), status: form.get("status") });
    await setTrackingStatus(db, user.id, input.eventId, input.status);
    refresh(input.eventId);
    return { ok: true, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function untrackAction(_prev: TrackState, form: FormData): Promise<TrackState> {
  const user = await requireUser();
  try {
    const id = eventId.parse(form.get("eventId"));
    await removeTracking(db, user.id, id);
    refresh(id);
    return { ok: true, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function saveNoteAction(_prev: TrackState, form: FormData): Promise<TrackState> {
  const user = await requireUser();
  try {
    const id = eventId.parse(form.get("eventId"));
    const note = z.string().max(1000, "Keep notes under 1,000 characters.").parse(String(form.get("note") ?? ""));
    await saveTrackingNote(db, user.id, id, note);
    refresh(id);
    return { ok: true, message: "Note saved.", at: Date.now() };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check the note.", at: Date.now() };
    return fail(e);
  }
}
