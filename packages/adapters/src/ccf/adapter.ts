// AI conference deadlines from ccf-deadlines (https://github.com/ccfddl/ccf-deadlines), MIT licence.
// A community-maintained list: each conference edition becomes one event in the "Conferences" category.
// Access: GitHub's contents API lists conference/AI/*.yml (one request), then each file is read from
// raw.githubusercontent.com. Runs once a day: the data changes slowly.
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  cleanText,
  parseDateRange,
  parseLocalDateTime,
  tagTopics,
  type NormalizedDeadline,
  type NormalizedEvent,
} from "@radar/core";
import type { AdapterRunOptions, FetchedListing, SourceAdapter } from "../contract";
import { PoliteHttp } from "../http";

const REPO = "ccfddl/ccf-deadlines";
const LISTING_URL = `https://api.github.com/repos/${REPO}/contents/conference/AI?ref=main`;

/** Well-known conferences' main topics (by their DBLP key), on top of words in the description. */
const TOPICS_BY_DBLP: Record<string, string[]> = {
  nips: ["machine-learning", "deep-learning"],
  icml: ["machine-learning"],
  iclr: ["deep-learning", "machine-learning"],
  aistats: ["machine-learning"],
  uai: ["machine-learning"],
  colt: ["machine-learning"],
  alt: ["machine-learning"],
  acml: ["machine-learning"],
  cvpr: ["computer-vision"],
  iccv: ["computer-vision"],
  eccv: ["computer-vision"],
  wacv: ["computer-vision"],
  bmvc: ["computer-vision"],
  accv: ["computer-vision"],
  acl: ["nlp"],
  emnlp: ["nlp"],
  naacl: ["nlp"],
  eacl: ["nlp"],
  coling: ["nlp"],
  conll: ["nlp"],
  ijcnlp: ["nlp"],
  nlpcc: ["nlp"],
  colm: ["llms", "nlp"],
  icra: ["robotics"],
  iros: ["robotics"],
  rss: ["robotics"],
  corl: ["robotics"],
};

const str = z.union([z.string(), z.number()]).transform(String).nullable().optional();
const timelineRow = z
  .object({ abstract_deadline: str, deadline: str, rebuttal_deadline: str, decision_deadline: str, comment: str })
  .passthrough();

export const ccfEditionSchema = z.object({
  file: z.string(),
  title: z.string(),
  description: str,
  dblp: str,
  rank: z.record(z.string(), z.unknown()).nullable().optional(),
  conf: z.object({
    year: z.union([z.number(), z.string()]).transform(Number),
    id: z.string().min(1),
    link: str,
    timeline: z.array(timelineRow).nullable().optional(),
    timezone: str,
    date: str,
    place: str,
  }),
});
export type CcfEdition = z.infer<typeof ccfEditionSchema>;

const conferenceFileSchema = z.array(
  z.object({
    title: z.string(),
    description: str,
    dblp: str,
    rank: z.record(z.string(), z.unknown()).nullable().optional(),
    confs: z.array(z.record(z.string(), z.unknown())).nullable().optional(),
  }),
);

function placeFacts(place: string | null | undefined): Pick<NormalizedEvent, "format" | "venue" | "city" | "state" | "country"> {
  const p = cleanText(place);
  if (!p) return { format: null, venue: null, city: null, state: null, country: null };
  const lower = p.toLowerCase();
  if (/^(virtual|online)\b/.test(lower)) return { format: "online", venue: null, city: null, state: null, country: null };
  const format = /\bhybrid\b/.test(lower) ? "hybrid" : "offline";
  const clean = p.replace(/\s*\((hybrid|virtual)\)\s*/gi, " ").trim();
  // Several host cities ("Sydney, Australia; Atlanta, USA"): keep the text, no single city.
  if (clean.includes(";")) return { format, venue: clean, city: null, state: null, country: null };
  const parts = clean.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 1) return { format, venue: null, city: parts[0]!, state: null, country: null };
  return {
    format,
    venue: null,
    city: parts[0]!,
    state: parts.length >= 3 ? parts.slice(1, -1).join(", ") : null,
    country: parts.at(-1)!,
  };
}

export function normalizeCcf(raw: unknown, ctx: { now?: Date } = {}): NormalizedEvent | { skip: string } {
  const now = ctx.now ?? new Date();
  const e = ccfEditionSchema.parse(raw);
  const { conf } = e;
  const zone = conf.timezone ?? "AoE";

  const deadlines: NormalizedDeadline[] = [];
  const rounds = conf.timeline ?? [];
  rounds.forEach((row, i) => {
    // Round names are sometimes whole sentences; keep labels short (the full text stays in the source file).
    const comment = cleanText(row.comment);
    const short = comment && comment.length > 32 ? `${comment.slice(0, 30).replace(/[\s,;:(]+\S*$/, "")}…` : comment;
    const round = short ?? (rounds.length > 1 ? `round ${i + 1}` : null);
    const label = (base: string) => (round ? `${base} (${round})` : base);
    const add = (type: NormalizedDeadline["type"], value: string | null | undefined, base: string) => {
      const p = parseLocalDateTime(value, zone);
      if (p) deadlines.push({ type, label: label(base), dueAt: p.date, timeKnown: p.timeKnown });
    };
    add("abstract", row.abstract_deadline, "Abstract deadline");
    add("final_submission", row.deadline, "Paper deadline");
    add("other", row.rebuttal_deadline, "Rebuttal");
    add("other", row.decision_deadline, "Notification");
  });

  const dates = parseDateRange(conf.date);
  const endsAt = dates?.end ?? null;
  const lastDeadline = deadlines.reduce<Date | null>((m, d) => (!m || d.dueAt > m ? d.dueAt : m), null);

  // Past editions are history, not opportunities.
  if (endsAt && endsAt < now) return { skip: "past edition" };
  if (!endsAt && conf.year < now.getUTCFullYear() && (!lastDeadline || lastDeadline < now)) return { skip: "past edition" };

  const dblp = (e.dblp ?? "").toLowerCase();
  const fileUrl = `https://github.com/${REPO}/blob/main/conference/AI/${e.file}`;
  const link = conf.link && /^https?:\/\//.test(conf.link) ? conf.link : null;
  const desc = cleanText(e.description);
  const ranks = e.rank && typeof e.rank === "object" ? Object.entries(e.rank).filter(([, v]) => typeof v === "string" && v !== "N") : [];

  const descriptionLines = [
    desc,
    conf.date ? `Dates: ${conf.date}` : null,
    conf.place ? `Place: ${conf.place}` : null,
    ranks.length ? `Rankings: ${ranks.map(([k, v]) => `${k.toUpperCase()} ${v}`).join(", ")}` : null,
    "Deadlines are given in the conference's own time zone and converted here; check the official site before submitting.",
  ].filter(Boolean);

  return {
    externalId: conf.id,
    sourceUrl: fileUrl,
    title: `${e.title} ${conf.year}`,
    description: descriptionLines.join("\n"),
    categorySlug: "conferences",
    organizer: desc,
    organizerUrl: null,
    officialUrl: link,
    registrationUrl: link,
    ...placeFacts(conf.place),
    startsAt: dates?.start ?? null,
    endsAt,
    prizePoolAmount: null,
    prizePoolCurrency: null,
    prizeStatus: "unknown",
    isFree: null, // conference fees aren't in the data
    registrationFeeAmount: null,
    feeStatus: "unknown",
    teamMin: null,
    teamMax: null,
    eligibility: [],
    topicSlugs: [...new Set(["ai-research", ...(TOPICS_BY_DBLP[dblp] ?? []), ...tagTopics(e.title, desc)])],
    registrationOpen: null,
    deadlines,
  };
}

export const ccfAdapter: SourceAdapter = {
  slug: "ccf-deadlines",
  name: "CCF Deadlines",
  runEveryHours: 24,
  verifiedSource: false, // community-maintained list, not the organisers' own site

  createHttp({ env: _env, ...overrides } = {}) {
    return new PoliteHttp({
      origin: "https://api.github.com",
      allowedUrls: [
        /^https:\/\/api\.github\.com\/repos\/ccfddl\/ccf-deadlines\/contents\/conference\/AI\?ref=main$/,
        /^https:\/\/raw\.githubusercontent\.com\/ccfddl\/ccf-deadlines\/[\w.-]+\/conference\/AI\/[\w.-]+\.ya?ml$/,
      ],
      minIntervalMs: 1000,
      headers: { Accept: "application/vnd.github+json" },
      ...overrides,
    });
  },

  async *fetchListings(http: PoliteHttp, opts: AdapterRunOptions = {}): AsyncGenerator<FetchedListing> {
    const listing = z
      .array(z.object({ name: z.string(), type: z.string(), download_url: z.string().nullable() }))
      .parse(await http.getJson(LISTING_URL));
    const files = listing.filter((f) => f.type === "file" && /\.ya?ml$/.test(f.name) && f.download_url);
    opts.log?.(`ccf-deadlines: ${files.length} AI conference files`);
    const seen = new Set<string>();
    for (const f of files) {
      const conferences = conferenceFileSchema.parse(parseYaml(await http.getText(f.download_url!)));
      for (const c of conferences) {
        for (const conf of c.confs ?? []) {
          const id = typeof conf.id === "string" ? conf.id : null;
          if (!id || seen.has(id)) continue;
          seen.add(id);
          yield { externalId: id, raw: { file: f.name, title: c.title, description: c.description, dblp: c.dblp, rank: c.rank, conf } };
        }
      }
    }
  },

  normalize: normalizeCcf,
};
