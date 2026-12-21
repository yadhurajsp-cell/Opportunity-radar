// Checks on what an AI model says about a listing. Pure functions: no I/O.
// The rule: a fact the model reads from a listing is kept only when it comes with a quote that really appears
// in the listing text, it parses cleanly, and the source didn't already give that fact. Source data always wins.

/** Bump when the prompt or checks change, so every event is read again. */
export const ENRICHMENT_VERSION = 1;

export const FACT_FIELDS = ["format", "is_free", "team_min", "team_max", "eligibility", "prize_pool"] as const;
export type FactField = (typeof FACT_FIELDS)[number];

/** What the model returns. Values are strings so small local models can follow the shape reliably. */
export interface ModelOutput {
  summary: string;
  category: string;
  topics: string[];
  facts: { field: string; value: string; quote: string }[];
}

/** Facts the source already has, so the model can't overwrite them. */
export interface KnownFacts {
  format: string | null;
  isFree: boolean | null;
  teamMin: number | null;
  teamMax: number | null;
  eligibility: string[];
  prizePoolAmount: number | null;
}

export interface AcceptedFacts {
  format?: "online" | "offline" | "hybrid";
  isFree?: boolean;
  teamMin?: number;
  teamMax?: number;
  eligibility?: string[];
  prizePoolAmount?: number;
  prizePoolCurrency?: string;
}

export interface CheckedEnrichment {
  summary: string | null;
  categorySlug: string | null;
  topicSlugs: string[];
  facts: AcceptedFacts;
  /** Each accepted fact with the quote that supports it, for provenance. */
  evidence: { field: FactField; value: unknown; quote: string }[];
  /** Everything dropped, and why. Kept so a reviewer can see what the model tried. */
  rejected: { what: string; reason: string }[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** True when the quote appears in the source text (ignoring case, spacing and curly quotes). */
export function quoteFound(quote: string, sourceText: string): boolean {
  const q = norm(quote).replace(/^["'.…\s]+|["'.…\s]+$/g, "");
  return q.length >= 4 && norm(sourceText).includes(q);
}

/** Digits in the summary that aren't in the listing are a sign of an invented number (a date, an amount). */
export function inventedNumbers(summary: string, sourceText: string): string[] {
  const src = norm(sourceText).replace(/[,\s]/g, "");
  const nums = summary.match(/\d[\d,.]*\d|\d/g) ?? [];
  return [...new Set(nums.map((n) => n.replace(/[,]/g, "").replace(/\.$/, "")))].filter((n) => !src.includes(n));
}

const CURRENCY: Record<string, string> = { "$": "USD", "₹": "INR", "€": "EUR", "£": "GBP", rs: "INR", inr: "INR", usd: "USD", eur: "EUR", gbp: "GBP" };

function parsePrize(value: string): { amount: number; currency: string; written: string } | null {
  const v = value.trim().toLowerCase().replace(/\s+/g, " ");
  const m = /^(\$|₹|€|£|rs\.?|inr|usd|eur|gbp)? ?([\d,]+(?:\.\d+)?) ?(lakh|lakhs|k|crore)? ?(inr|usd|eur|gbp)?$/.exec(v);
  if (!m) return null;
  const currency = CURRENCY[(m[1] ?? m[4] ?? "").replace(".", "")];
  if (!currency) return null; // an amount without a currency is not a fact we can show
  let amount = Number(m[2]!.replace(/,/g, ""));
  const unit = m[3];
  if (unit === "k") amount *= 1_000;
  if (unit === "lakh" || unit === "lakhs") amount *= 100_000;
  if (unit === "crore") amount *= 10_000_000;
  return Number.isFinite(amount) && amount > 0 && amount < 1e10 ? { amount, currency, written: m[2]!.replace(/,/g, "") } : null;
}

function parseBool(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (["true", "yes", "free", "no fee", "free of cost", "free to enter"].includes(v)) return true;
  if (["false", "no", "paid", "fee"].includes(v)) return false;
  return null;
}

function parseTeam(value: string): number | null {
  const n = Number(value.trim());
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null;
}

export function checkEnrichment(
  out: ModelOutput,
  ctx: { sourceText: string; known: KnownFacts; categorySlugs: readonly string[]; topicSlugs: readonly string[] },
): CheckedEnrichment {
  const rejected: CheckedEnrichment["rejected"] = [];
  const facts: AcceptedFacts = {};
  const evidence: CheckedEnrichment["evidence"] = [];

  // Summary: short, plain, and no numbers the listing doesn't contain.
  let summary: string | null = (out.summary ?? "").replace(/\s+/g, " ").trim();
  if (!summary) summary = null;
  else if (summary.length > 400) summary = summary.slice(0, 397).replace(/\s+\S*$/, "") + "…";
  if (summary) {
    const bad = inventedNumbers(summary, ctx.sourceText);
    if (bad.length) {
      rejected.push({ what: "summary", reason: `mentions ${bad.join(", ")}, which the listing doesn't` });
      summary = null;
    } else if (/https?:\/\//i.test(summary)) {
      rejected.push({ what: "summary", reason: "contains a link" });
      summary = null;
    }
  }

  const categorySlug = ctx.categorySlugs.includes(out.category) ? out.category : null;
  if (out.category && out.category !== "none" && !categorySlug) rejected.push({ what: `category ${out.category}`, reason: "not one of ours" });

  const topicSlugs = [...new Set(out.topics ?? [])].filter((t) => ctx.topicSlugs.includes(t)).slice(0, 5);
  for (const t of out.topics ?? []) if (!ctx.topicSlugs.includes(t)) rejected.push({ what: `topic ${t}`, reason: "not one of ours" });

  for (const f of out.facts ?? []) {
    const what = `${f.field} = ${f.value}`;
    if (!(FACT_FIELDS as readonly string[]).includes(f.field)) {
      rejected.push({ what, reason: "unknown field" });
      continue;
    }
    const field = f.field as FactField;
    if (!f.quote || !quoteFound(f.quote, ctx.sourceText)) {
      rejected.push({ what, reason: "quote not found in the listing" });
      continue;
    }
    const k = ctx.known;
    const keep = (value: unknown) => evidence.push({ field, value, quote: f.quote.trim() });
    switch (field) {
      case "format": {
        const v = f.value.trim().toLowerCase().replace("in-person", "offline").replace("in person", "offline").replace("virtual", "online");
        if (k.format) rejected.push({ what, reason: "source already gives this" });
        else if (v === "online" || v === "offline" || v === "hybrid") (facts.format = v), keep(v);
        else rejected.push({ what, reason: "unreadable value" });
        break;
      }
      case "is_free": {
        const v = parseBool(f.value);
        if (k.isFree !== null) rejected.push({ what, reason: "source already gives this" });
        else if (v !== null) (facts.isFree = v), keep(v);
        else rejected.push({ what, reason: "unreadable value" });
        break;
      }
      case "team_min":
      case "team_max": {
        const v = parseTeam(f.value);
        const has = field === "team_min" ? k.teamMin : k.teamMax;
        if (has !== null) rejected.push({ what, reason: "source already gives this" });
        else if (v !== null) {
          if (field === "team_min") facts.teamMin = v;
          else facts.teamMax = v;
          keep(v);
        } else rejected.push({ what, reason: "unreadable value" });
        break;
      }
      case "eligibility": {
        const items = f.value
          .split(/[;,\n]/)
          .map((x) => x.trim())
          .filter((x) => x.length >= 2 && x.length <= 60)
          .slice(0, 5);
        if (k.eligibility.length) rejected.push({ what, reason: "source already gives this" });
        else if (items.length) (facts.eligibility = items), keep(items);
        else rejected.push({ what, reason: "unreadable value" });
        break;
      }
      case "prize_pool": {
        const p = parsePrize(f.value);
        if (k.prizePoolAmount !== null) rejected.push({ what, reason: "source already gives this" });
        else if (!p) rejected.push({ what, reason: "needs an amount and a currency" });
        // The number as written ("50,000", or "2" in "2 lakh") must be in the supporting quote.
        else if (norm(f.quote).replace(/[,\s]/g, "").includes(p.written))
          (facts.prizePoolAmount = p.amount), (facts.prizePoolCurrency = p.currency), keep({ amount: p.amount, currency: p.currency });
        else rejected.push({ what, reason: "amount not in the quote" });
        break;
      }
    }
  }
  if (facts.teamMin && facts.teamMax && facts.teamMin > facts.teamMax) {
    rejected.push({ what: "team size", reason: "minimum above maximum" });
    delete facts.teamMin;
    delete facts.teamMax;
  }
  const still = (field: FactField) =>
    ({
      format: facts.format !== undefined,
      is_free: facts.isFree !== undefined,
      team_min: facts.teamMin !== undefined,
      team_max: facts.teamMax !== undefined,
      eligibility: facts.eligibility !== undefined,
      prize_pool: facts.prizePoolAmount !== undefined,
    })[field];
  return { summary, categorySlug, topicSlugs, facts, evidence: evidence.filter((e) => still(e.field)), rejected };
}
