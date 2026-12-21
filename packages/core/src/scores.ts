// Two separate scores, both explainable and computed without AI (so they cost nothing per user):
// - quality: how complete and trustworthy a listing is (same for everyone)
// - match:   how well a listing fits one person's preferences (with plain-language reasons)

export interface ScoredEvent {
  categorySlug: string | null;
  topicSlugs: string[];
  format: string | null;
  city: string | null;
  isFree: boolean | null;
  prizeStatus: string;
  hasPrizeAmount: boolean;
  eligibility: string[];
  verified: boolean;
  hasOfficialUrl: boolean;
  hasSummary: boolean;
  descriptionLength: number;
  startsAt: Date | null;
  nextDeadline: Date | null;
  deadlineTimeKnown: boolean;
  /** Distance to the nearest of the person's saved places (in-person and hybrid events that could be placed). */
  distance?: { km: number; from: string; radiusKm: number } | null;
  /** Why an in-person event has no distance, e.g. "Couldn't find "X" in the city list". */
  locationNote?: string | null;
}

export interface QualityScore {
  score: number; // 0–100
  label: "Complete" | "Good" | "Sparse";
  gaps: string[];
}

/** How complete the listing is. Each missing fact is named, so the score can be explained. */
export function qualityScore(e: ScoredEvent): QualityScore {
  const checks: [boolean, number, string][] = [
    [e.nextDeadline !== null, 20, "deadline"],
    [e.deadlineTimeKnown, 5, "deadline time"],
    [e.format !== null, 10, "format"],
    [e.format === "online" || e.format === null || e.city !== null, 10, "location"],
    [e.startsAt !== null, 10, "event dates"],
    [e.isFree !== null, 10, "fee"],
    [e.hasPrizeAmount || e.prizeStatus !== "unknown" || e.categorySlug === "conferences", 5, "prizes"],
    [e.descriptionLength >= 200, 10, "description"],
    [e.verified, 10, "verified source"],
    [e.hasOfficialUrl || e.verified, 5, "official link"],
    [e.hasSummary, 5, "summary"],
  ];
  const score = checks.reduce((n, [ok, w]) => n + (ok ? w : 0), 0);
  return {
    score,
    label: score >= 80 ? "Complete" : score >= 55 ? "Good" : "Sparse",
    gaps: checks.filter(([ok]) => !ok).map(([, , name]) => name),
  };
}

export interface MatchPrefs {
  topicSlugs: string[];
  categorySlugs: string[];
  formats: string[];
  educationLevel: string | null;
  /** Whether the person has saved any places. Without one, in-person events can't be judged by distance. */
  hasLocations?: boolean;
  /** Names used for display, keyed by slug. */
  topicNames?: Record<string, string>;
  categoryNames?: Record<string, string>;
}

export interface MatchScore {
  score: number; // 0–100
  reasons: string[];
  cautions: string[];
}

const EDUCATION_WORDS: Record<string, RegExp> = {
  high_school: /\b(school students?|high school|class (9|10|11|12)|k-?12)\b/i,
  undergraduate: /\b(undergrad\w*|ug\b|b\.?tech|b\.?e\b|bachelor'?s?|college students?|engineering students?)/i,
  postgraduate: /\b(postgrad\w*|pg\b|m\.?tech|master'?s?|mba)\b/i,
  phd: /\b(ph\.?d|doctoral)\b/i,
  graduated: /\b(professionals?|working|experienced|freshers?|graduates?)\b/i,
};
const STUDENT_ONLY = /\b(students? only|only (for )?students|must be (a )?(currently )?enrolled|currently enrolled)\b/i;

const list = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Whether an event can be a match by place: online and hybrid always; in person only within a saved radius. */
export function withinReach(e: Pick<ScoredEvent, "format" | "distance">, hasLocations: boolean): "yes" | "no" | "unknown" {
  if (e.format !== "offline") return "yes"; // online, hybrid, or format not stated
  if (!hasLocations) return "no";
  if (!e.distance) return "unknown";
  return e.distance.km <= e.distance.radiusKm ? "yes" : "no";
}

const km = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString("en-IN"));

/**
 * Fit for one person, out of 100: topics 40, kind of event 20, format 10, place 10, eligibility 10, listing quality 10.
 * Choosing nothing for a preference means "anything", which scores a neutral middle value.
 */
export function matchScore(e: ScoredEvent, p: MatchPrefs, quality: QualityScore): MatchScore {
  const reasons: string[] = [];
  const cautions: string[] = [];
  let score = 0;

  // Topics: up to 40.
  const shared = p.topicSlugs.filter((t) => e.topicSlugs.includes(t)); // in the order of the person's list
  if (!p.topicSlugs.length) score += 20;
  else if (shared.length) {
    score += shared.length >= 2 ? 40 : 30;
    reasons.push(`Matches your topics: ${list(shared.map((t) => p.topicNames?.[t] ?? t))}`);
  }

  // Kind of event: up to 20.
  if (!p.categorySlugs.length) score += 10;
  else if (e.categorySlug && p.categorySlugs.includes(e.categorySlug)) {
    score += 20;
    reasons.push(`${p.categoryNames?.[e.categorySlug] ?? e.categorySlug}, which you chose`);
  }

  // Format: up to 10. Unknown format is neutral.
  if (!p.formats.length || !e.format) score += 5;
  else if (p.formats.includes(e.format)) {
    score += 10;
    reasons.push(e.format === "online" ? "Online, as you prefer" : e.format === "hybrid" ? "Hybrid, as you prefer" : "In person, as you prefer");
  } else cautions.push(`It's ${e.format === "offline" ? "in person" : e.format}, which isn't one of your formats`);

  // Place: up to 10. Closer is better within the radius; online needs no travel.
  if (e.format === "online" || e.format === "hybrid") score += 10;
  else if (e.format === "offline") {
    if (e.distance) {
      const { km: d, from, radiusKm } = e.distance;
      if (d <= radiusKm) {
        score += Math.round(10 - 5 * (d / radiusKm));
        reasons.push(d < 5 ? `In ${from}` : `${km(d)} km from ${from}`);
      } else cautions.push(`${km(d)} km from ${from}, outside your ${km(radiusKm)} km`);
    } else if (p.hasLocations) {
      score += 3;
      cautions.push(`Location not confirmed${e.locationNote ? `: ${e.locationNote}` : ""}`);
    } else cautions.push("In person: add a location to see how far it is");
  } else score += 5;

  // Eligibility: up to 10, or a caution when the listing seems to be for someone else.
  const elig = e.eligibility.join("; ");
  if (!elig) score += 6;
  else if (p.educationLevel) {
    const mentions = Object.entries(EDUCATION_WORDS).filter(([, re]) => re.test(elig)).map(([level]) => level);
    if (mentions.includes(p.educationLevel)) {
      score += 10;
      reasons.push("Open to people at your stage");
    } else if (p.educationLevel === "graduated" && STUDENT_ONLY.test(elig)) {
      cautions.push(`Eligibility says "${e.eligibility[0]}"`);
    } else if (mentions.length && !mentions.includes(p.educationLevel)) {
      cautions.push(`Eligibility says "${e.eligibility[0]}". Check you qualify`);
    } else score += 6;
  } else score += 6;

  // Listing quality: up to 10.
  score += Math.round(quality.score / 10);

  if (e.isFree === true) reasons.push("Free to enter");

  return { score: Math.max(0, Math.min(100, score)), reasons, cautions };
}
