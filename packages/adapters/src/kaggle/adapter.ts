// Kaggle competitions through Kaggle's official API (the same endpoint its own `kaggle` CLI uses):
//   POST https://api.kaggle.com/v1/competitions.CompetitionApiService/ListCompetitions
// Needs the user's own free Kaggle token in .env:
//   KAGGLE_API_TOKEN=KGAT_…            (new tokens, Settings → API → Create New Token)
//   or KAGGLE_USERNAME + KAGGLE_KEY    (legacy kaggle.json keys)
// Kaggle's Terms forbid crawling/scraping pages and copying "any significant portion" of its content,
// so this adapter uses only the official API and keeps only listing facts (title, dates, reward, link),
// not full descriptions or any competition data.
import { z } from "zod";
import { cleanText, tagTopics, type NormalizedDeadline, type NormalizedEvent } from "@radar/core";
import type { AdapterRunOptions, FetchedListing, SourceAdapter } from "../contract";
import { PoliteHttp } from "../http";

const ENDPOINT = "https://api.kaggle.com/v1/competitions.CompetitionApiService/ListCompetitions";
const PAGE_SIZE = 50;

type Env = Record<string, string | undefined>;

function authHeader(env: Env): string | null {
  const token = env.KAGGLE_API_TOKEN?.trim();
  if (token) return `Bearer ${token}`;
  const user = env.KAGGLE_USERNAME?.trim();
  const key = env.KAGGLE_KEY?.trim();
  if (user && key) return `Basic ${Buffer.from(`${user}:${key}`).toString("base64")}`;
  return null;
}

const nstr = z.string().nullable().optional();
export const kaggleCompetitionSchema = z.object({
  id: z.number().optional(),
  ref: z.string().min(1),
  title: nstr,
  url: nstr,
  description: nstr,
  organizationName: nstr,
  hostName: nstr,
  category: nstr,
  reward: nstr,
  tags: z.array(z.object({ name: nstr, ref: nstr }).passthrough()).nullable().optional(),
  deadline: nstr,
  enabledDate: nstr,
  newEntrantDeadline: nstr,
  mergerDeadline: nstr,
  maxTeamSize: z.number().nullable().optional(),
  evaluationMetric: nstr,
  submissionsDisabled: z.boolean().nullable().optional(),
});

const pageSchema = z.object({
  competitions: z.array(z.unknown()).default([]),
  nextPageToken: z.string().nullable().optional(),
});

/** "$50,000" → 50000 USD; "50,000 Usd" → 50000 USD; "Knowledge", "Kudos", "Swag" → no cash amount. */
export function parseReward(reward: string | null | undefined): { amount: number; currency: string } | null {
  if (!reward) return null;
  const r = reward.trim();
  const symbol = /^([$€£₹])\s?([\d,]+(?:\.\d+)?)$/.exec(r);
  if (symbol) {
    const currency = { $: "USD", "€": "EUR", "£": "GBP", "₹": "INR" }[symbol[1] as "$" | "€" | "£" | "₹"];
    return { amount: Number(symbol[2]!.replace(/,/g, "")), currency };
  }
  const code = /^([\d,]+(?:\.\d+)?)\s*([A-Za-z]{3})$/.exec(r);
  if (code) return { amount: Number(code[1]!.replace(/,/g, "")), currency: code[2]!.toUpperCase() };
  return null;
}

function date(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function normalizeKaggle(raw: unknown, ctx: { now?: Date } = {}): NormalizedEvent | { skip: string } {
  const now = ctx.now ?? new Date();
  const c = kaggleCompetitionSchema.parse(raw);
  const deadline = date(c.deadline);
  if (deadline && deadline < now) return { skip: "deadline passed" };
  if (c.submissionsDisabled) return { skip: "submissions closed" };

  const url = c.url?.startsWith("https://www.kaggle.com/") ? c.url : `https://www.kaggle.com/competitions/${encodeURIComponent(c.ref)}`;
  const title = cleanText(c.title) ?? c.ref;
  const tags = (c.tags ?? []).map((t) => t.name).filter((x): x is string => Boolean(x));
  const reward = parseReward(c.reward);

  const deadlines: NormalizedDeadline[] = [];
  const entry = date(c.newEntrantDeadline);
  if (entry && entry > now) deadlines.push({ type: "registration", label: "Entry deadline (accept the rules)", dueAt: entry, timeKnown: true });
  const merger = date(c.mergerDeadline);
  if (merger && merger > now) deadlines.push({ type: "other", label: "Team merger deadline", dueAt: merger, timeKnown: true });
  if (deadline) deadlines.push({ type: "final_submission", label: "Final submission deadline", dueAt: deadline, timeKnown: true });

  const short = cleanText(c.description);
  return {
    externalId: c.ref,
    sourceUrl: url,
    title,
    // Kaggle's one-line summary only. Rules and data stay on Kaggle.
    description: [short, c.reward ? `Reward: ${c.reward}` : null, c.evaluationMetric ? `Evaluation: ${c.evaluationMetric}` : null, c.category ? `Kaggle category: ${c.category}` : null]
      .filter(Boolean)
      .join("\n"),
    categorySlug: "ai-ml-challenges",
    organizer: cleanText(c.organizationName) ?? cleanText(c.hostName) ?? "Kaggle",
    organizerUrl: null,
    officialUrl: url,
    registrationUrl: url,
    format: "online",
    venue: null,
    city: null,
    state: null,
    country: null,
    startsAt: date(c.enabledDate),
    endsAt: deadline,
    prizePoolAmount: reward?.amount ?? null,
    prizePoolCurrency: reward?.currency ?? null,
    prizeStatus: reward ? "known" : "unknown",
    isFree: true, // entering Kaggle competitions is free
    registrationFeeAmount: 0,
    feeStatus: "known",
    teamMin: 1,
    teamMax: c.maxTeamSize ?? null,
    eligibility: [],
    topicSlugs: [...new Set(["machine-learning", ...tagTopics(title, short, tags.join(", "))])],
    registrationOpen: entry ? entry > now : true,
    deadlines,
  };
}

export const kaggleAdapter: SourceAdapter = {
  slug: "kaggle",
  name: "Kaggle",
  runEveryHours: 12,
  verifiedSource: true,

  configProblem(env: Env = process.env) {
    return authHeader(env)
      ? null
      : "Kaggle needs your free API token. On kaggle.com go to Settings → API → Create New Token, then add KAGGLE_API_TOKEN=… to .env.";
  },

  createHttp({ env = process.env, ...overrides } = {}) {
    const auth = authHeader(env);
    return new PoliteHttp({
      origin: "https://api.kaggle.com",
      allowedUrls: [/^https:\/\/api\.kaggle\.com\/v1\/competitions\.CompetitionApiService\/ListCompetitions$/],
      headers: auth ? { Authorization: auth } : {},
      minIntervalMs: 1500,
      ...overrides,
    });
  },

  async *fetchListings(http: PoliteHttp, opts: AdapterRunOptions = {}): AsyncGenerator<FetchedListing> {
    const maxPages = opts.maxPages ?? 10;
    const seen = new Set<string>();
    let pageToken: string | undefined;
    for (let page = 1; page <= maxPages; page++) {
      const body = pageSchema.parse(
        await http.postJson(ENDPOINT, { group: "COMPETITION_LIST_TAB_GENERAL", pageSize: PAGE_SIZE, ...(pageToken ? { pageToken } : {}) }),
      );
      opts.log?.(`kaggle page ${page}: ${body.competitions.length} competitions`);
      for (const item of body.competitions) {
        const ref = (item as { ref?: unknown })?.ref;
        if (typeof ref !== "string" || seen.has(ref)) continue;
        seen.add(ref);
        yield { externalId: ref, raw: item };
      }
      pageToken = body.nextPageToken || undefined;
      if (!pageToken || body.competitions.length === 0) break;
    }
  },

  normalize: normalizeKaggle,
};
