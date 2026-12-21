// Validation for every preference form. Runs on the server for every save;
// the browser's own checks are only a convenience.
import { z } from "zod";

export const MAX_LOCATIONS = 5;
export const DEFAULT_RADIUS_KM = 250;
export const RADIUS_MIN = 1;
export const RADIUS_MAX = 5000;

export const EDUCATION_LEVELS = [
  ["high_school", "High school"],
  ["undergraduate", "Undergraduate"],
  ["postgraduate", "Postgraduate"],
  ["phd", "PhD"],
  ["graduated", "Graduated / working"],
  ["other", "Other"],
] as const;

export const FORMATS = [
  ["online", "Online"],
  ["offline", "In person"],
  ["hybrid", "Hybrid"],
] as const;

export function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null);

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  timezone: z.string().refine(isValidTimezone, "Choose a valid time zone."),
  educationLevel: z
    .enum(EDUCATION_LEVELS.map(([v]) => v) as [string, ...string[]])
    .nullable()
    .default(null),
  institution: optionalText(150),
  fieldOfStudy: optionalText(100),
  graduationYear: z.coerce
    .number()
    .int()
    .min(1980, "Enter a year from 1980.")
    .max(2045, "Enter a year up to 2045.")
    .nullable()
    .default(null),
});
export type ProfileInput = z.infer<typeof profileSchema>;

const idList = z.array(z.coerce.number().int().positive()).max(50);
export const topicsSchema = z.object({ topicIds: idList });
export const eventTypesSchema = z.object({
  categoryIds: idList,
  formats: z.array(z.enum(["online", "offline", "hybrid"])).max(3),
});

export const radiusSchema = z.coerce
  .number({ message: "Enter a radius in km." })
  .int("Use a whole number of km.")
  .min(RADIUS_MIN, `Radius must be at least ${RADIUS_MIN} km.`)
  .max(RADIUS_MAX, `Radius can be at most ${RADIUS_MAX} km.`);

export const addLocationSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("place"),
    placeId: z.coerce.number({ message: "Choose a city from the suggestions." }).int().positive("Choose a city from the suggestions."),
    radiusKm: radiusSchema,
  }),
  z.object({
    source: z.literal("browser"),
    lat: z.coerce.number().min(-90).max(90),
    lon: z.coerce.number().min(-180).max(180),
    radiusKm: radiusSchema,
  }),
]);

export const notificationsSchema = z.object({
  emailDigest: z.boolean(),
  inApp: z.boolean(),
  digestHour: z.coerce.number().int().min(0).max(23),
  deadlineReminderDays: z.coerce.number().int().min(1).max(14),
});
export type NotificationsInput = z.infer<typeof notificationsSchema>;
