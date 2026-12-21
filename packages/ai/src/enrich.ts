// Reads one listing with a model: a short summary, a category and topics from our own lists, and any
// missing facts the text states. Every answer is then checked against the listing (packages/core/src/enrich.ts).
import { z } from "zod";
import { checkEnrichment, FACT_FIELDS, type CheckedEnrichment, type KnownFacts } from "@radar/core";
import type { AiProvider } from "./provider";

/** Bump when the prompt changes, so every listing is read again. */
export const PROMPT_VERSION = 1;

export interface ListingForAi {
  title: string;
  organizer: string | null;
  description: string | null;
  eligibility: string[];
  known: KnownFacts;
}

export function outputSchema(categorySlugs: readonly string[], topicSlugs: readonly string[]) {
  return z.object({
    summary: z.string(),
    category: z.enum([...categorySlugs, "none"] as unknown as [string, ...string[]]),
    topics: z.array(z.enum(topicSlugs as unknown as [string, ...string[]])),
    facts: z.array(
      z.object({
        field: z.enum(FACT_FIELDS),
        value: z.string(),
        quote: z.string(),
      }),
    ),
  });
}

const SYSTEM = `You read one listing for an AI/ML opportunity (a hackathon, conference, competition, workshop and so on) and report what it says.
Rules:
- Use only the listing text. Never guess or add outside knowledge.
- summary: 1 or 2 plain sentences, under 50 words, saying what it is and who it's for. No dates, amounts or links unless they appear in the listing.
- category: the single best kind of event from the allowed list, or "none".
- topics: only topics the listing is clearly about, from the allowed list. An empty list is fine.
- facts: only for facts listed under "Missing facts", and only when the listing states them.
  For each fact copy a short exact quote from the listing that proves it.
  format: online, offline or hybrid. is_free: true or false. team_min / team_max: a whole number.
  eligibility: who may take part, separated by semicolons. prize_pool: total prize money with its currency, e.g. "INR 50000" or "$10,000".
- If the listing doesn't say something, leave it out.`;

/** The text quotes are checked against: exactly what the model was shown. */
export function listingText(l: ListingForAi, maxChars = 6000): string {
  return [
    `Title: ${l.title}`,
    l.organizer ? `Organiser: ${l.organizer}` : null,
    l.eligibility.length ? `Eligibility: ${l.eligibility.join("; ")}` : null,
    `Description:\n${(l.description ?? "(none)").slice(0, maxChars)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function missingFacts(k: KnownFacts): string[] {
  const out: string[] = [];
  if (!k.format) out.push("format");
  if (k.isFree === null) out.push("is_free");
  if (k.teamMin === null) out.push("team_min");
  if (k.teamMax === null) out.push("team_max");
  if (!k.eligibility.length) out.push("eligibility");
  if (k.prizePoolAmount === null) out.push("prize_pool");
  return out;
}

export async function enrichListing(
  provider: AiProvider,
  listing: ListingForAi,
  taxonomy: { categories: { slug: string; name: string }[]; topics: { slug: string; name: string }[] },
): Promise<CheckedEnrichment> {
  const categorySlugs = taxonomy.categories.map((c) => c.slug);
  const topicSlugs = taxonomy.topics.map((t) => t.slug);
  const text = listingText(listing);
  const missing = missingFacts(listing.known);
  const prompt = [
    `Allowed categories: ${taxonomy.categories.map((c) => `${c.slug} (${c.name})`).join(", ")}`,
    `Allowed topics: ${taxonomy.topics.map((t) => `${t.slug} (${t.name})`).join(", ")}`,
    `Missing facts: ${missing.length ? missing.join(", ") : "none (return an empty facts list)"}`,
    "",
    "Listing:",
    "<<<",
    text,
    ">>>",
  ].join("\n");

  const out = await provider.generateJson({ system: SYSTEM, prompt, schema: outputSchema(categorySlugs, topicSlugs), maxTokens: 800 });
  return checkEnrichment(out, { sourceText: text, known: listing.known, categorySlugs, topicSlugs });
}
