"use server";
// Server actions for onboarding and settings. Each one:
// 1. gets the user from the session (never from the form),
// 2. validates the form on the server,
// 3. saves, then either redirects to the next step or reports "Saved".
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPlace } from "@/lib/places/search";
import {
  PreferenceError,
  addLocation,
  completeOnboarding,
  deleteLocation,
  saveNotifications,
  saveProfile,
  setEventTypes,
  setTopics,
  updateLocationRadius,
} from "@/lib/preferences/data";
import {
  addLocationSchema,
  eventTypesSchema,
  notificationsSchema,
  profileSchema,
  radiusSchema,
  topicsSchema,
} from "@/lib/preferences/schema";

export type FormState = { ok: boolean; message?: string; error?: string; at?: number } | null;

const blankToNull = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : String(v));

/** Only same-site paths in our own app may be used as "next" targets. */
function safeNext(next: string | null) {
  return next && /^\/(onboarding|home|settings)(\?[\w=&-]*)?$/.test(next) ? next : null;
}

async function run(next: string | null, work: (userId: string) => Promise<void>): Promise<FormState> {
  const user = await requireUser();
  try {
    await work(user.id);
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check the form and try again." };
    if (e instanceof PreferenceError) return { ok: false, error: e.message };
    console.error("preference save failed", e);
    return { ok: false, error: "Something went wrong while saving. Try again." };
  }
  revalidatePath("/settings");
  revalidatePath("/home");
  const target = safeNext(next);
  if (target) redirect(target);
  return { ok: true, message: "Saved.", at: Date.now() };
}

export async function saveProfileAction(next: string | null, _prev: FormState, form: FormData) {
  return run(next, async (userId) => {
    const input = profileSchema.parse({
      name: form.get("name") ?? "",
      timezone: form.get("timezone") ?? "",
      educationLevel: blankToNull(form.get("educationLevel")),
      institution: form.get("institution") ?? "",
      fieldOfStudy: form.get("fieldOfStudy") ?? "",
      graduationYear: blankToNull(form.get("graduationYear")),
    });
    await saveProfile(db, userId, input);
  });
}

export async function saveTopicsAction(next: string | null, _prev: FormState, form: FormData) {
  return run(next, async (userId) => {
    const { topicIds } = topicsSchema.parse({ topicIds: form.getAll("topic") });
    await setTopics(db, userId, topicIds);
  });
}

export async function saveEventTypesAction(next: string | null, _prev: FormState, form: FormData) {
  return run(next, async (userId) => {
    const { categoryIds, formats } = eventTypesSchema.parse({
      categoryIds: form.getAll("category"),
      formats: form.getAll("format"),
    });
    await setEventTypes(db, userId, categoryIds, formats);
  });
}

export async function saveNotificationsAction(next: string | null, _prev: FormState, form: FormData) {
  return run(next, async (userId) => {
    const input = notificationsSchema.parse({
      emailDigest: form.get("emailDigest") === "on",
      inApp: form.get("inApp") === "on",
      digestHour: form.get("digestHour"),
      deadlineReminderDays: form.get("deadlineReminderDays"),
    });
    await saveNotifications(db, userId, input);
    if (form.get("finishOnboarding") === "1") await completeOnboarding(db, userId);
  });
}

export async function addLocationAction(_prev: FormState, form: FormData): Promise<FormState> {
  return run(null, async (userId) => {
    const input = addLocationSchema.parse({
      source: form.get("source"),
      placeId: form.get("placeId") || undefined,
      lat: form.get("lat"),
      lon: form.get("lon"),
      radiusKm: form.get("radiusKm"),
    });
    if (input.source === "place") {
      // Coordinates come from our own city list, not from the browser.
      const place = await getPlace(db, input.placeId);
      if (!place) throw new PreferenceError("Choose a city from the suggestions.");
      await addLocation(db, userId, { label: place.label, lat: place.lat, lon: place.lon, radiusKm: input.radiusKm, source: "manual" });
    } else {
      // Rounded to about 1 km: enough for radius search, and less precise than a home address.
      const round = (n: number) => Math.round(n * 100) / 100;
      await addLocation(db, userId, {
        label: "My current location",
        lat: round(input.lat),
        lon: round(input.lon),
        radiusKm: input.radiusKm,
        source: "browser",
      });
    }
  });
}

export async function updateRadiusAction(_prev: FormState, form: FormData): Promise<FormState> {
  return run(null, async (userId) => {
    const id = Number(form.get("locationId"));
    const radiusKm = radiusSchema.parse(form.get("radiusKm"));
    if (!(await updateLocationRadius(db, userId, id, radiusKm))) throw new PreferenceError("That location no longer exists.");
  });
}

export async function deleteLocationAction(_prev: FormState, form: FormData): Promise<FormState> {
  return run(null, async (userId) => {
    const id = Number(form.get("locationId"));
    if (!(await deleteLocation(db, userId, id))) throw new PreferenceError("That location no longer exists.");
  });
}

/** "Skip for now" on the last step, or "Finish" without changes. */
export async function finishOnboardingAction() {
  const user = await requireUser();
  await completeOnboarding(db, user.id);
  revalidatePath("/home");
  redirect("/home");
}
