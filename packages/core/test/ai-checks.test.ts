import { describe, expect, it } from "vitest";
import { checkEnrichment, inventedNumbers, matchScore, qualityScore, quoteFound, withinReach, type ScoredEvent } from "../src";

const LISTING = `AI Agents Hackathon 2027
Build autonomous agents with open-source LLMs. Participation is completely free for all students.
Teams of 2 to 4 members. Open to undergraduate and postgraduate students across India.
Prize pool worth ₹1,50,000 for the top three teams. The event runs online on Unstop.`;

const ctx = {
  sourceText: LISTING,
  known: { format: null, isFree: null, teamMin: null, teamMax: null, eligibility: [], prizePoolAmount: null },
  categorySlugs: ["hackathons", "conferences"],
  topicSlugs: ["ai-agents", "llms", "nlp"],
};

describe("checking what the model says", () => {
  it("keeps facts backed by a real quote", () => {
    const r = checkEnrichment(
      {
        summary: "A free online hackathon for students to build autonomous agents with open-source LLMs, in teams of 2 to 4.",
        category: "hackathons",
        topics: ["ai-agents", "llms"],
        facts: [
          { field: "is_free", value: "true", quote: "Participation is completely free" },
          { field: "team_min", value: "2", quote: "Teams of 2 to 4 members" },
          { field: "team_max", value: "4", quote: "Teams of 2 to 4 members" },
          { field: "format", value: "online", quote: "The event runs online" },
          { field: "prize_pool", value: "₹150000", quote: "Prize pool worth ₹1,50,000" },
          { field: "eligibility", value: "Undergraduate students; Postgraduate students", quote: "Open to undergraduate and postgraduate students" },
        ],
      },
      ctx,
    );
    expect(r.facts).toEqual({
      isFree: true,
      teamMin: 2,
      teamMax: 4,
      format: "online",
      prizePoolAmount: 150000,
      prizePoolCurrency: "INR",
      eligibility: ["Undergraduate students", "Postgraduate students"],
    });
    expect(r.summary).toMatch(/^A free online hackathon/);
    expect(r.evidence).toHaveLength(6);
    expect(r.rejected).toEqual([]);
  });

  it("drops a fact whose quote isn't in the listing", () => {
    const r = checkEnrichment({ summary: "", category: "none", topics: [], facts: [{ field: "is_free", value: "false", quote: "A registration fee of ₹500 applies" }] }, ctx);
    expect(r.facts).toEqual({});
    expect(r.rejected[0]).toMatchObject({ reason: "quote not found in the listing" });
  });

  it("never overwrites a fact the source already gave", () => {
    const r = checkEnrichment(
      { summary: "", category: "none", topics: [], facts: [{ field: "format", value: "offline", quote: "The event runs online" }] },
      { ...ctx, known: { ...ctx.known, format: "online" } },
    );
    expect(r.facts).toEqual({});
    expect(r.rejected[0]!.reason).toBe("source already gives this");
  });

  it("refuses a summary with a number the listing doesn't contain", () => {
    const r = checkEnrichment({ summary: "Win $10,000 by 5 March.", category: "hackathons", topics: [], facts: [] }, ctx);
    expect(r.summary).toBeNull();
    expect(r.rejected[0]!.reason).toMatch(/10000/);
  });

  it("refuses a prize amount that isn't in its quote, or has no currency", () => {
    const r = checkEnrichment(
      {
        summary: "",
        category: "none",
        topics: [],
        facts: [
          { field: "prize_pool", value: "₹500000", quote: "Prize pool worth ₹1,50,000" },
          { field: "prize_pool", value: "150000", quote: "Prize pool worth ₹1,50,000" },
        ],
      },
      ctx,
    );
    expect(r.facts.prizePoolAmount).toBeUndefined();
    expect(r.rejected.map((x) => x.reason)).toEqual(["amount not in the quote", "needs an amount and a currency"]);
  });

  it("keeps only our own categories and topics", () => {
    const r = checkEnrichment({ summary: "", category: "party", topics: ["ai-agents", "blockchain"], facts: [] }, ctx);
    expect(r.categorySlug).toBeNull();
    expect(r.topicSlugs).toEqual(["ai-agents"]);
    expect(r.rejected.map((x) => x.what)).toEqual(["category party", "topic blockchain"]);
  });

  it("matches quotes despite case, spacing and curly quotes", () => {
    expect(quoteFound("  PARTICIPATION is   completely free ", LISTING)).toBe(true);
    expect(quoteFound("free", LISTING)).toBe(true);
    expect(quoteFound("abc", LISTING)).toBe(false); // too short to prove anything
    expect(inventedNumbers("Teams of 2 to 4, ₹1,50,000 in prizes", LISTING)).toEqual([]);
  });
});

const base: ScoredEvent = {
  categorySlug: "hackathons",
  topicSlugs: ["ai-agents", "llms"],
  format: "online",
  city: null,
  isFree: true,
  prizeStatus: "known",
  hasPrizeAmount: true,
  eligibility: ["Undergraduate"],
  verified: true,
  hasOfficialUrl: false,
  hasSummary: true,
  descriptionLength: 800,
  startsAt: new Date("2027-01-10"),
  nextDeadline: new Date("2027-01-05"),
  deadlineTimeKnown: true,
};

describe("scores", () => {
  it("quality names what's missing", () => {
    expect(qualityScore(base)).toMatchObject({ score: 100, label: "Complete", gaps: [] });
    const sparse = qualityScore({ ...base, nextDeadline: null, deadlineTimeKnown: false, isFree: null, startsAt: null, verified: false, descriptionLength: 20, hasSummary: false });
    expect(sparse.label).toBe("Sparse");
    expect(sparse.gaps).toEqual(["deadline", "deadline time", "event dates", "fee", "description", "verified source", "official link", "summary"]);
  });

  it("an in-person event needs a city for full quality; a conference needs no prize", () => {
    expect(qualityScore({ ...base, format: "offline", city: null }).gaps).toContain("location");
    expect(qualityScore({ ...base, categorySlug: "conferences", prizeStatus: "unknown", hasPrizeAmount: false }).gaps).not.toContain("prizes");
  });

  it("match explains itself and ranks a close fit higher", () => {
    const q = qualityScore(base);
    const prefs = {
      topicSlugs: ["ai-agents", "llms"],
      categorySlugs: ["hackathons"],
      formats: ["online"],
      educationLevel: "undergraduate",
      topicNames: { "ai-agents": "AI Agents", llms: "LLMs" },
      categoryNames: { hackathons: "Hackathons" },
    };
    const good = matchScore(base, prefs, q);
    expect(good.score).toBe(100);
    expect(good.reasons).toEqual(["Matches your topics: AI Agents and LLMs", "Hackathons, which you chose", "Online, as you prefer", "Open to people at your stage", "Free to enter"]);

    const weak = matchScore({ ...base, topicSlugs: ["robotics"], categorySlug: "conferences", format: "offline" }, prefs, q);
    expect(weak.score).toBeLessThan(40);
    expect(weak.cautions).toEqual(["It's in person, which isn't one of your formats", "In person: add a location to see how far it is"]);
  });

  it("warns when eligibility seems to be for someone else", () => {
    const m = matchScore({ ...base, eligibility: ["PhD scholars"] }, { topicSlugs: [], categorySlugs: [], formats: [], educationLevel: "undergraduate" }, qualityScore(base));
    expect(m.cautions).toEqual(['Eligibility says "PhD scholars". Check you qualify']);
  });

  it("judges in-person events by distance from the nearest saved place", () => {
    const q = qualityScore(base);
    const prefs = { topicSlugs: [], categorySlugs: [], formats: [], educationLevel: null, hasLocations: true };
    const near = matchScore({ ...base, format: "offline", distance: { km: 120.4, from: "Pune", radiusKm: 250 } }, prefs, q);
    expect(near.reasons).toContain("120 km from Pune");
    const far = matchScore({ ...base, format: "offline", distance: { km: 900, from: "Pune", radiusKm: 250 } }, prefs, q);
    expect(far.cautions).toEqual(["900 km from Pune, outside your 250 km"]);
    expect(near.score).toBeGreaterThan(far.score);
    const unplaced = matchScore({ ...base, format: "offline", distance: null, locationNote: 'Couldn\'t find "X Campus" in the city list' }, prefs, q);
    expect(unplaced.cautions).toEqual(['Location not confirmed: Couldn\'t find "X Campus" in the city list']);
  });

  it("decides who an event can reach: online always, in person only within a radius", () => {
    expect(withinReach({ format: "online" }, false)).toBe("yes");
    expect(withinReach({ format: "hybrid", distance: { km: 5000, from: "Pune", radiusKm: 100 } }, true)).toBe("yes");
    expect(withinReach({ format: "offline" }, false)).toBe("no");
    expect(withinReach({ format: "offline", distance: null }, true)).toBe("unknown");
    expect(withinReach({ format: "offline", distance: { km: 99, from: "Pune", radiusKm: 100 } }, true)).toBe("yes");
    expect(withinReach({ format: "offline", distance: { km: 101, from: "Pune", radiusKm: 100 } }, true)).toBe("no");
  });

  it("no preferences means a neutral score, not zero", () => {
    const m = matchScore(base, { topicSlugs: [], categorySlugs: [], formats: [], educationLevel: null }, qualityScore(base));
    expect(m.score).toBe(20 + 10 + 5 + 10 + 6 + 10);
  });
});
