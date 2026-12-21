import { dedupeKey } from "./text";

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** Trigram similarity between two titles, 0–1 (the same measure Postgres pg_trgm uses). */
export function titleSimilarity(a: string, b: string): number {
  const ka = dedupeKey(a);
  const kb = dedupeKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  const ta = trigrams(ka);
  const tb = trigrams(kb);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

export interface DedupeFacts {
  title: string;
  organizer: string | null;
  city: string | null;
  endsAt: Date | null;
}

const DAY = 86_400_000;

/**
 * Scores how likely two listings are the same opportunity. Never merges by itself:
 * a high score creates a candidate for review, and only exact source matches are merged automatically.
 */
export function duplicateScore(a: DedupeFacts, b: DedupeFacts): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const sim = titleSimilarity(a.title, b.title);
  let score = sim * 0.7;
  reasons.push(`title ${Math.round(sim * 100)}% similar`);

  if (a.organizer && b.organizer && dedupeKey(a.organizer) === dedupeKey(b.organizer)) {
    score += 0.15;
    reasons.push("same organiser");
  }
  if (a.city && b.city && dedupeKey(a.city) === dedupeKey(b.city)) {
    score += 0.05;
    reasons.push("same city");
  }
  if (a.endsAt && b.endsAt) {
    const gap = Math.abs(a.endsAt.getTime() - b.endsAt.getTime());
    if (gap <= 3 * DAY) {
      score += 0.1;
      reasons.push("end dates within 3 days");
    } else if (gap > 60 * DAY) {
      // Same name, months apart: probably a different edition.
      score -= 0.3;
      reasons.push("end dates more than 60 days apart");
    }
  }
  return { score: Math.max(0, Math.min(1, score)), reasons };
}

/** Score at or above which two events are flagged for review as possible duplicates. */
export const DUPLICATE_REVIEW_THRESHOLD = 0.75;
