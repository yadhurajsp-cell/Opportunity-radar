// Unstop adapter.
// Access basis (checked 2026-12-16, see SOURCE_STATUS.md): Unstop's own listing pages load
// /api/public/opportunity/search-result, and robots.txt allows /api/public/* for all user agents.
// Its terms of use contain no clause against automated access.
import { z } from "zod";
import {
  cleanText,
  htmlToText,
  mentionsAI,
  parseSourceDate,
  tagTopics,
  type NormalizedDeadline,
  type NormalizedEvent,
} from "@radar/core";
import type { AdapterRunOptions, FetchedListing, SourceAdapter } from "../contract";
import { PoliteHttp } from "../http";

const ORIGIN = "https://unstop.com";
const SEARCH_PATH = "/api/public/opportunity/search-result";
const PER_PAGE = 30;

/** Opportunity types we read, and the platform category each one maps to. */
export const UNSTOP_TYPES = { hackathons: "hackathons", competitions: "competitions" } as const;
type UnstopType = keyof typeof UNSTOP_TYPES;

const nullableStr = z.string().nullable().optional();

// Only the fields we use. Unknown extra fields are allowed: Unstop adds fields often.
export const unstopListingSchema = z.object({
  id: z.number(),
  title: z.string().min(1),
  type: z.string(),
  region: nullableStr,
  status: nullableStr,
  regn_open: z.union([z.number(), z.boolean()]).nullable().optional(),
  public_url: z.string(),
  seo_url: nullableStr,
  end_date: nullableStr,
  isPaid: z.boolean().nullable().optional(),
  details: nullableStr,
  organisation: z.object({ name: nullableStr, public_url: nullableStr }).nullable().optional(),
  address_with_country_logo: z
    .object({
      address: nullableStr,
      city: nullableStr,
      state: nullableStr,
      country: z.object({ name: nullableStr }).nullable().optional(),
    })
    .nullable()
    .optional(),
  prizes: z
    .array(
      z.object({
        cash: z.number().nullable().optional(),
        currencyCode: nullableStr,
        prize_type: nullableStr,
      }),
    )
    .nullable()
    .optional(),
  regnRequirements: z
    .object({
      start_regn_dt: nullableStr,
      end_regn_dt: nullableStr,
      reg_status: nullableStr,
      min_team_size: z.number().nullable().optional(),
      max_team_size: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  filters: z.array(z.object({ name: z.string(), type: nullableStr })).nullable().optional(),
  required_skills: z.array(z.object({ skill_name: nullableStr })).nullable().optional(),
  workfunction: z.array(z.object({ name: nullableStr })).nullable().optional(),
});
export type UnstopListing = z.infer<typeof unstopListingSchema>;

const pageSchema = z.object({
  data: z.object({
    current_page: z.number(),
    last_page: z.number(),
    data: z.array(z.unknown()),
  }),
});

function toFormat(region: string | null | undefined): NormalizedEvent["format"] {
  return region === "online" || region === "offline" || region === "hybrid" ? region : null;
}

export function normalizeUnstop(raw: unknown): NormalizedEvent | { skip: string } {
  const o = unstopListingSchema.parse(raw);

  // Unstop ignores filter values it doesn't know, so every result is checked here too.
  if (!(o.type in UNSTOP_TYPES)) return { skip: `unexpected type ${o.type}` };
  if (o.status && o.status !== "LIVE") return { skip: `status ${o.status}` };

  const skills = (o.required_skills ?? []).map((s) => s.skill_name).filter(Boolean).join(", ");
  const roles = (o.workfunction ?? []).map((w) => w.name).filter(Boolean).join(", ");
  const description = htmlToText(o.details);
  // AI Opportunity Radar is about AI/ML: listings that never mention it are out of scope.
  if (!mentionsAI(o.title, skills, roles, description)) return { skip: "not about AI/ML" };

  const addr = o.address_with_country_logo;
  const reg = o.regnRequirements;
  const cashPrizes = (o.prizes ?? []).filter((p) => (p.cash ?? 0) > 0);
  const currencies = [...new Set(cashPrizes.map((p) => p.currencyCode).filter(Boolean))];

  const deadlines: NormalizedDeadline[] = [];
  const opens = parseSourceDate(reg?.start_regn_dt);
  if (opens) deadlines.push({ type: "registration_open", label: "Registration opens", dueAt: opens.date, timeKnown: opens.timeKnown });
  const closes = parseSourceDate(reg?.end_regn_dt);
  if (closes) deadlines.push({ type: "registration", label: "Registration closes", dueAt: closes.date, timeKnown: closes.timeKnown });
  const ends = parseSourceDate(o.end_date);
  if (ends && (!closes || ends.date.getTime() !== closes.date.getTime())) {
    deadlines.push({ type: "event_end", label: "Ends", dueAt: ends.date, timeKnown: ends.timeKnown });
  }

  // Links must point at Unstop itself; anything else in the data is ignored.
  const url = o.seo_url?.startsWith(`${ORIGIN}/`) ? o.seo_url : `${ORIGIN}/${o.public_url.replace(/^\/+/, "")}`;
  const regOpen = o.regn_open == null ? null : Boolean(o.regn_open) && (reg?.reg_status ?? "STARTED") === "STARTED";

  return {
    externalId: String(o.id),
    sourceUrl: url,
    title: cleanText(o.title)!,
    description,
    categorySlug: UNSTOP_TYPES[o.type as UnstopType],
    organizer: cleanText(o.organisation?.name),
    organizerUrl: o.organisation?.public_url ? `${ORIGIN}/${o.organisation.public_url}` : null,
    officialUrl: null, // the listing doesn't give the organiser's own event site
    registrationUrl: url, // registration happens on the Unstop page
    format: toFormat(o.region),
    venue: cleanText(addr?.address),
    city: cleanText(addr?.city),
    state: cleanText(addr?.state),
    country: cleanText(addr?.country?.name),
    startsAt: null, // the listing has no event start date
    endsAt: ends?.date ?? null,
    // A total only when every cash prize uses one currency; anything else is left unknown rather than guessed.
    prizePoolAmount: cashPrizes.length && currencies.length === 1 ? cashPrizes.reduce((s, p) => s + (p.cash ?? 0), 0) : null,
    prizePoolCurrency: cashPrizes.length && currencies.length === 1 ? currencies[0]! : null,
    prizeStatus: cashPrizes.length && currencies.length === 1 ? "known" : currencies.length > 1 ? "conflicting" : "unknown",
    isFree: o.isPaid == null ? null : !o.isPaid,
    registrationFeeAmount: o.isPaid === false ? 0 : null,
    feeStatus: o.isPaid === false ? "known" : "unknown",
    teamMin: reg?.min_team_size ?? null,
    teamMax: reg?.max_team_size ?? null,
    eligibility: (o.filters ?? []).filter((f) => f.type === "eligible").map((f) => f.name),
    topicSlugs: tagTopics(o.title, skills, roles, description),
    registrationOpen: regOpen,
    deadlines,
  };
}

export const unstopAdapter: SourceAdapter = {
  slug: "unstop",
  name: "Unstop",
  runEveryHours: 6,
  verifiedSource: true,

  createHttp({ env: _env, ...overrides } = {}) {
    return new PoliteHttp({
      origin: ORIGIN,
      // Only the public listing endpoint. robots.txt disallows the rest of /api/.
      allowedUrls: [/^https:\/\/unstop\.com\/api\/public\/opportunity\/search-result\?/],
      ...overrides,
    });
  },

  async *fetchListings(http: PoliteHttp, opts: AdapterRunOptions = {}): AsyncGenerator<FetchedListing> {
    const maxPages = opts.maxPages ?? 20;
    const seen = new Set<string>();
    for (const type of Object.keys(UNSTOP_TYPES)) {
      for (let page = 1; page <= maxPages; page++) {
        const q = new URLSearchParams({ opportunity: type, page: String(page), per_page: String(PER_PAGE), oppstatus: "open" });
        const body = pageSchema.parse(await http.getJson(`${SEARCH_PATH}?${q}`));
        opts.log?.(`unstop ${type} page ${page}/${body.data.last_page}: ${body.data.data.length} listings`);
        for (const item of body.data.data) {
          const id = (item as { id?: unknown })?.id;
          if (id == null) continue;
          const key = String(id);
          if (seen.has(key)) continue; // the same listing can appear on two pages if the list shifts mid-run
          seen.add(key);
          yield { externalId: key, raw: item };
        }
        if (page >= body.data.last_page || body.data.data.length === 0) break;
      }
    }
  },

  normalize: normalizeUnstop,
};
