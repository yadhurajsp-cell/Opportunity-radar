// Reads listings with the configured AI model (Milestone 4) and stores the checked result per event.
// - Only events that haven't ended. Newest first.
// - Each listing is read once; it is read again only when its text, known facts or the prompt change.
// - A failed reading is retried on later runs, up to 3 times.
// - A setup problem (Ollama not running, model not downloaded, bad API key) stops the run at once with
//   a message, instead of failing every listing one by one.
import { createHash } from "node:crypto";
import { desc, gt, inArray, isNull, or } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import { ENRICHMENT_VERSION, type KnownFacts } from "@radar/core";
import { AiError, enrichListing, listingText, PROMPT_VERSION, type AiProvider, type ListingForAi } from "@radar/ai";

export const MAX_ATTEMPTS = 3;

export interface EnrichResult {
  considered: number;
  read: number;
  succeeded: number;
  failed: number;
  upToDate: number;
  stoppedBecause: string | null;
}

export function inputHash(provider: AiProvider, l: ListingForAi) {
  return createHash("sha256")
    .update(JSON.stringify([ENRICHMENT_VERSION, PROMPT_VERSION, provider.name, provider.model, listingText(l), l.known]))
    .digest("hex");
}

export async function enrichPending(
  db: Database,
  provider: AiProvider,
  opts: { limit?: number; force?: boolean; now?: Date; log?: (m: string) => void } = {},
): Promise<EnrichResult> {
  const now = opts.now ?? new Date();
  const log = opts.log ?? (() => {});
  const limit = opts.limit ?? 25;
  const result: EnrichResult = { considered: 0, read: 0, succeeded: 0, failed: 0, upToDate: 0, stoppedBecause: null };

  const ready = await provider.check();
  if (!ready.ok) return { ...result, stoppedBecause: ready.problem };

  const [categories, topics] = await Promise.all([db.select().from(s.category), db.select().from(s.topic)]);
  const taxonomy = { categories, topics };

  const events = await db
    .select({
      id: s.event.id,
      title: s.event.title,
      organizer: s.event.organizer,
      description: s.event.description,
      eligibility: s.event.eligibility,
      format: s.event.format,
      isFree: s.event.isFree,
      teamMin: s.event.teamMin,
      teamMax: s.event.teamMax,
      prizePoolAmount: s.event.prizePoolAmount,
    })
    .from(s.event)
    .where(or(isNull(s.event.endsAt), gt(s.event.endsAt, now)))
    .orderBy(desc(s.event.discoveredAt), desc(s.event.id));
  if (!events.length) return result;

  const existing = await db
    .select()
    .from(s.eventEnrichment)
    .where(inArray(s.eventEnrichment.eventId, events.map((e) => e.id)));
  const byEvent = new Map(existing.map((x) => [x.eventId, x]));

  for (const e of events) {
    result.considered++;
    const known: KnownFacts = {
      format: e.format,
      isFree: e.isFree,
      teamMin: e.teamMin,
      teamMax: e.teamMax,
      eligibility: e.eligibility,
      prizePoolAmount: e.prizePoolAmount === null ? null : Number(e.prizePoolAmount),
    };
    const listing: ListingForAi = { title: e.title, organizer: e.organizer, description: e.description, eligibility: e.eligibility, known };
    const hash = inputHash(provider, listing);
    const prev = byEvent.get(e.id);
    const sameInput = prev?.inputHash === hash;
    if (!opts.force && sameInput && (prev.status === "succeeded" || prev.attempts >= MAX_ATTEMPTS)) {
      result.upToDate++;
      continue;
    }
    if (result.read >= limit) continue;
    result.read++;

    const attempts = sameInput && prev ? prev.attempts + 1 : 1;
    const base = { eventId: e.id, inputHash: hash, provider: provider.name, model: provider.model, attempts, updatedAt: new Date() };
    try {
      const r = await enrichListing(provider, listing, taxonomy);
      const row = {
        ...base,
        status: "succeeded",
        summary: r.summary,
        categorySlug: r.categorySlug,
        topicSlugs: r.topicSlugs,
        facts: r.facts,
        evidence: r.evidence,
        rejected: r.rejected,
        error: null,
        attempts: 1,
      };
      await db.insert(s.eventEnrichment).values(row).onConflictDoUpdate({ target: s.eventEnrichment.eventId, set: row });
      result.succeeded++;
      log(`  read: ${e.title}${r.rejected.length ? ` (${r.rejected.length} claim(s) dropped by the checks)` : ""}`);
    } catch (err) {
      const message = (err as Error).message;
      if (err instanceof AiError && !err.retryable) {
        result.read--;
        result.stoppedBecause = message;
        break;
      }
      // A failed reading replaces an older one: a summary of text that has since changed could be wrong.
      const row = { ...base, status: "failed", summary: null, categorySlug: null, topicSlugs: [], facts: {}, evidence: [], rejected: [], error: message.slice(0, 500) };
      await db.insert(s.eventEnrichment).values(row).onConflictDoUpdate({ target: s.eventEnrichment.eventId, set: row });
      result.failed++;
      log(`  failed: ${e.title}: ${message}`);
    }
  }
  return result;
}

export function describeResult(r: EnrichResult, provider: AiProvider) {
  if (r.stoppedBecause && r.read === 0) return `AI (${provider.name} ${provider.model}): not run. ${r.stoppedBecause}`;
  const left = r.considered - r.upToDate - r.read;
  return (
    `AI (${provider.name} ${provider.model}): read ${r.read}, succeeded ${r.succeeded}, failed ${r.failed}, already up to date ${r.upToDate}` +
    (left > 0 ? `, ${left} still to read (next run)` : "") +
    (r.stoppedBecause ? `. Stopped: ${r.stoppedBecause}` : "")
  );
}
