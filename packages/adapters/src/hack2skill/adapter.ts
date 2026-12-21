// Hackathons and tech events from Hack2Skill (hack2skill.com), an Indian hackathon platform.
// Access: the public JSON endpoints the site's own pages call. Their robots.txt says `Allow: /` and `Allow: /event/`
// and does not disallow /api/, and they publish no site-wide terms of use (only a privacy and a cookie policy).
// See SOURCE_STATUS.md for the full assessment.
//
// Their robots.txt also lists ~480 individual /event/<slug> paths they don't want crawled. This adapter reads
// robots.txt at the start of every run and skips exactly those events, so the list can change without a code change.
import { z } from "zod";
import { cleanText, htmlToText, parseSourceDate, tagTopics, mentionsAI, type NormalizedDeadline, type NormalizedEvent } from "@radar/core";
import type { AdapterRunOptions, FetchedListing, SourceAdapter } from "../contract";
import { PoliteHttp } from "../http";
import { isAllowed, type RobotsRules } from "../robots";

const ORIGIN = "https://hack2skill.com";
const LIST_URL = `${ORIGIN}/api/v1/innovator/public/event/list?page=1&records=100`;
const detailUrl = (slug: string) => `${ORIGIN}/api/v1/event/${encodeURIComponent(slug)}/event-details`;

/** Template text that comes with an unfilled event page. Never stored as if it were a real description. */
const PLACEHOLDER = /lorem ipsum|dolor sit amet|coming soon|^tbd$|^n\/?a$|^test$/i;
const realText = (v: unknown) => {
  const t = cleanText(typeof v === "string" ? v : null);
  return t && !PLACEHOLDER.test(t) ? t : null;
};

const tag = <T extends z.ZodTypeAny>(value: T) => z.object({ value: value.nullish(), isHidden: z.boolean().nullish() }).nullish();

export const listingSchema = z.object({
  _id: z.string().min(1),
  eventUrl: z.string().min(1),
  title: z.string().min(1),
  status: z.string().nullish(),
  flag: z.string().nullish(),
  registrationStart: z.string().nullish(),
  registrationEnd: z.string().nullish(),
  customEventUrl: z.string().nullish(),
  tags: z
    .object({
      mode: tag(z.string()),
      ticket: tag(z.string()),
      teamSize: z.object({ min: z.number().nullish(), max: z.number().nullish(), isHidden: z.boolean().nullish() }).nullish(),
      technology: tag(z.array(z.string())),
      region: tag(z.array(z.string())),
      age: z.object({ min: z.number().nullish(), max: z.number().nullish(), isHidden: z.boolean().nullish() }).nullish(),
    })
    .nullish(),
});

/** Only the parts of the much larger detail response this adapter uses. */
export const detailSchema = z
  .object({
    type: z.string().nullish(),
    submissionStart: z.string().nullish(),
    submissionEnd: z.string().nullish(),
    prize: z.string().nullish(),
    currency: z.string().nullish(),
    eligibility: z.string().nullish(),
    /** The "About" section, already turned from HTML into plain text. */
    about: z.string().nullish(),
    description: z.string().nullish(),
  })
  .partial();

export const rawSchema = z.object({ listing: listingSchema, detail: detailSchema.nullish() });
export type Hack2skillRaw = z.infer<typeof rawSchema>;

const listResponse = z.object({
  data: z.record(z.string(), z.array(z.unknown()).nullish()).nullish(),
});

/** Their event "type" to our categories. Anything else is left for the AI reading to classify. */
const CATEGORY: Record<string, string> = {
  HACKATHON: "hackathons",
  IDEATHON: "hackathons",
  CHALLENGE: "ai-ml-challenges",
  WORKSHOP: "workshops",
  BOOTCAMP: "workshops",
  WEBINAR: "webinars",
  CONFERENCE: "conferences",
  SUMMIT: "conferences",
  QUIZ: "ai-ml-challenges",
};

const FORMAT: Record<string, NormalizedEvent["format"]> = { VIRTUAL: "online", ONLINE: "online", IN_PERSON: "offline", OFFLINE: "offline", HYBRID: "hybrid" };

/** "₹1,00,000", "50000", "USD 5,000" → an amount with a currency. Placeholder or wordy text → nothing. */
export function parsePrize(prize: string | null | undefined, currency: string | null | undefined) {
  const t = realText(prize);
  if (!t) return null;
  const m = /^(?:(₹|\$|€|£|inr|usd|eur|gbp)\s*)?([\d,]+(?:\.\d+)?)\s*(lakhs?|crores?|k)?\s*(inr|usd|eur|gbp|rupees?)?$/i.exec(t.replace(/\s+/g, " ").trim());
  if (!m) return null;
  const unit = (m[3] ?? "").toLowerCase();
  const scale = unit.startsWith("lakh") ? 100_000 : unit.startsWith("crore") ? 10_000_000 : unit === "k" ? 1_000 : 1;
  const amount = Number(m[2]!.replace(/,/g, "")) * scale;
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e11) return null;
  const sym = (m[1] ?? m[4] ?? currency ?? "INR").toLowerCase();
  const code = { "₹": "INR", $: "USD", "€": "EUR", "£": "GBP", inr: "INR", usd: "USD", eur: "EUR", gbp: "GBP", rupee: "INR", rupees: "INR" }[sym];
  return code ? { amount, currency: code } : null;
}

export function normalizeHack2skill(raw: unknown, ctx: { now?: Date } = {}): NormalizedEvent | { skip: string } {
  const now = ctx.now ?? new Date();
  const { listing: l, detail } = rawSchema.parse(raw);
  const d = detail ?? {};

  if (l.status && l.status !== "APPROVED") return { skip: `status ${l.status}` };

  const when = (v: string | null | undefined) => parseSourceDate(v);
  const regOpens = when(l.registrationStart);
  const regCloses = when(l.registrationEnd);
  const subOpens = when(d.submissionStart);
  const subCloses = when(d.submissionEnd);
  const lastMs = Math.max(regCloses?.date.getTime() ?? -Infinity, subCloses?.date.getTime() ?? -Infinity);
  if (Number.isFinite(lastMs) && lastMs < now.getTime()) return { skip: "already closed" };

  // Their descriptions are often unfilled template text, so only real text is kept and searched.
  // Their "About" section holds the real write-up; the short title description is usually template text.
  const description = realText(d.about) ?? realText(d.description);
  const eligibilityText = realText(d.eligibility);
  const technology = (l.tags?.technology?.isHidden ? [] : (l.tags?.technology?.value ?? [])) ?? [];
  const haystack = [l.title, description, eligibilityText, technology.join(" "), d.type].filter(Boolean).join(" ");
  // This is a general hackathon platform, so keep only listings that are about AI/ML (as for Unstop).
  if (!mentionsAI(haystack)) return { skip: "not about AI/ML" };

  const mode = l.tags?.mode;
  const format = mode && !mode.isHidden && mode.value ? (FORMAT[mode.value.toUpperCase()] ?? null) : null;
  const ticket = l.tags?.ticket;
  const isFree = ticket && !ticket.isHidden && ticket.value ? ticket.value.toUpperCase() === "FREE" : null;
  const team = l.tags?.teamSize?.isHidden ? null : l.tags?.teamSize;
  const prize = parsePrize(d.prize, d.currency);
  const regions = (l.tags?.region?.isHidden ? [] : (l.tags?.region?.value ?? [])) ?? [];

  const deadlines: NormalizedDeadline[] = [];
  if (regOpens) deadlines.push({ type: "registration_open", label: "Registration opens", dueAt: regOpens.date, timeKnown: regOpens.timeKnown });
  if (regCloses) deadlines.push({ type: "registration", label: "Registration closes", dueAt: regCloses.date, timeKnown: regCloses.timeKnown });
  if (subCloses) deadlines.push({ type: "final_submission", label: "Submission deadline", dueAt: subCloses.date, timeKnown: subCloses.timeKnown });

  const age = l.tags?.age?.isHidden ? null : l.tags?.age;
  const eligibility = [eligibilityText, age?.min != null && age?.max != null ? `Ages ${age.min}–${age.max}` : null].filter((x): x is string => Boolean(x));

  return {
    externalId: l._id,
    // Always the organiser's page on hack2skill.com; `customEventUrl` can point anywhere, so it isn't trusted here.
    sourceUrl: `${ORIGIN}/event/${l.eventUrl}`,
    title: cleanText(l.title) ?? l.title,
    description: [description, regions.length ? `Regions: ${regions.join(", ")}` : null].filter(Boolean).join("\n") || null,
    categorySlug: (d.type ? CATEGORY[d.type.toUpperCase()] : undefined) ?? "hackathons",
    organizer: null, // the public listing doesn't name the organiser
    organizerUrl: null,
    officialUrl: null,
    registrationUrl: `${ORIGIN}/event/${l.eventUrl}`,
    format,
    venue: null,
    city: null, // the listing gives no city, only a broad region
    state: null,
    country: regions.length === 1 ? regions[0]! : null,
    startsAt: subOpens?.date ?? null,
    endsAt: subCloses?.date ?? regCloses?.date ?? null,
    prizePoolAmount: prize?.amount ?? null,
    prizePoolCurrency: prize?.currency ?? null,
    prizeStatus: prize ? "known" : "unknown",
    isFree,
    registrationFeeAmount: isFree === true ? 0 : null,
    feeStatus: isFree === null ? "unknown" : "known",
    teamMin: team?.min ?? null,
    teamMax: team?.max ?? null,
    eligibility,
    topicSlugs: tagTopics(l.title, description, technology.join(", ")),
    registrationOpen: regCloses ? regCloses.date > now && (!regOpens || regOpens.date <= now) : null,
    deadlines,
  };
}

export const hack2skillAdapter: SourceAdapter = {
  slug: "hack2skill",
  name: "Hack2Skill",
  runEveryHours: 12,
  verifiedSource: true,

  createHttp({ env: _env, ...overrides } = {}) {
    return new PoliteHttp({
      origin: ORIGIN,
      allowedUrls: [
        /^https:\/\/hack2skill\.com\/api\/v1\/innovator\/public\/event\/list\?/,
        /^https:\/\/hack2skill\.com\/api\/v1\/event\/[\w.~%-]+\/event-details$/,
      ],
      headers: { Accept: "application/json" },
      ...overrides,
    });
  },

  async *fetchListings(http: PoliteHttp, opts: AdapterRunOptions = {}): AsyncGenerator<FetchedListing> {
    // Their robots.txt names individual events they don't want crawled; read it first and honour it.
    const robots: RobotsRules = await http.loadRobots();

    const body = listResponse.parse(await http.getJson(LIST_URL));
    const listings = Object.values(body.data ?? {}).flatMap((group) => group ?? []);
    opts.log?.(`hack2skill: ${listings.length} listed events`);

    let skippedByRobots = 0;
    const seen = new Set<string>();
    for (const item of listings) {
      const parsed = listingSchema.safeParse(item);
      if (!parsed.success) continue;
      const l = parsed.data;
      if (seen.has(l._id)) continue;
      seen.add(l._id);
      if (!isAllowed(robots, `/event/${l.eventUrl}`)) {
        skippedByRobots++;
        continue;
      }
      // The detail call adds the event type and the submission deadlines; a failure there is not fatal.
      let detail: unknown = null;
      try {
        detail = extractDetail(await http.getJson(detailUrl(l.eventUrl)));
      } catch (e) {
        opts.log?.(`  hack2skill: no details for ${l.eventUrl} (${(e as Error).message})`);
      }
      yield { externalId: l._id, raw: { listing: l, detail } };
    }
    if (skippedByRobots) opts.log?.(`hack2skill: skipped ${skippedByRobots} event(s) their robots.txt asks crawlers to leave alone`);
  },

  normalize: normalizeHack2skill,
};

/** Pulls the few fields we use out of the large event-details response. */
export function extractDetail(body: unknown): z.infer<typeof detailSchema> {
  const d = (body as { data?: Record<string, unknown> })?.data ?? (body as Record<string, unknown>);
  const sections = Array.isArray(d?.sections) ? (d.sections as Record<string, unknown>[]) : [];
  const overview = sections.find((s) => s.type === "OVERVIEW");
  const categories = Array.isArray(overview?.category) ? (overview.category as Record<string, unknown>[]) : [];
  const block = (type: string) => {
    const c = categories.find((x) => x.type === type);
    if (c?.isHidden) return undefined; // the site hides it, so we don't show it either
    const data = Array.isArray(c?.data) ? (c.data as Record<string, unknown>[]) : [];
    return data[0];
  };
  const eligibility = block("ELIGIBILTY"); // their spelling
  const title = block("TITLE");
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const aboutSection = sections.find((x) => x.type === "ABOUT" && !x.isHidden);
  const aboutCat = Array.isArray(aboutSection?.category) ? (aboutSection.category as Record<string, unknown>[]) : [];
  const aboutData = Array.isArray(aboutCat[0]?.data) ? (aboutCat[0].data as Record<string, unknown>[]) : [];
  const aboutHtml = str(aboutData[0]?.description);
  return {
    type: str(d?.type),
    submissionStart: str(d?.submissionStart),
    submissionEnd: str(d?.submissionEnd),
    prize: str(eligibility?.prize),
    currency: str(eligibility?.currency),
    eligibility: str(eligibility?.eligibility),
    about: (aboutHtml ? htmlToText(aboutHtml) : null)?.slice(0, 4000),
    description: str(title?.description),
  };
}
