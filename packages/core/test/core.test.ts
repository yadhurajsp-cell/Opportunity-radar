import { describe, expect, it } from "vitest";
import {
  dedupeKey,
  diffDeadlines,
  diffFields,
  duplicateScore,
  DUPLICATE_REVIEW_THRESHOLD,
  htmlToText,
  mentionsAI,
  parseSourceDate,
  tagTopics,
  titleSimilarity,
} from "../src";

describe("htmlToText", () => {
  it("keeps the words, drops tags, decodes entities and keeps list structure", () => {
    const html = "<p><strong>Overview:</strong></p>\n<ul>\n<li>Registrations:&nbsp;Now Open</li><li>Team of 4 &amp; mentors</li></ul><script>x()</script>";
    expect(htmlToText(html)).toBe("Overview:\n\n• Registrations: Now Open\n• Team of 4 & mentors");
  });
  it("returns null for empty input", () => {
    expect(htmlToText("")).toBeNull();
    expect(htmlToText("<p> </p>")).toBeNull();
  });
});

describe("dedupeKey", () => {
  it("ignores case, punctuation and accents but keeps years", () => {
    expect(dedupeKey("Mackathons Primus 2026 | ₹70,000 Prize Pool Hackathon")).toBe("mackathons primus 2026 70 000 prize pool hackathon");
    expect(dedupeKey("Café AI-Sprint!")).toBe("cafe ai sprint");
    expect(dedupeKey("HackFest 2026")).not.toBe(dedupeKey("HackFest 2027"));
  });
});

describe("parseSourceDate", () => {
  it("keeps an explicit time", () => {
    const r = parseSourceDate("2026-12-27T23:59:00+05:30");
    expect(r?.date.toISOString()).toBe("2026-12-27T18:29:00.000Z");
    expect(r?.timeKnown).toBe(true);
  });
  it("treats midnight and bare dates as 'time not given'", () => {
    expect(parseSourceDate("2026-12-16T00:00:00+05:30")?.timeKnown).toBe(false);
    expect(parseSourceDate("2026-12-16")?.timeKnown).toBe(false);
  });
  it("returns null for missing or broken values", () => {
    expect(parseSourceDate(null)).toBeNull();
    expect(parseSourceDate("not a date")).toBeNull();
  });
});

describe("tagTopics", () => {
  it("finds topics from the listing's own words", () => {
    expect(tagTopics("Ai Agent Sprint Hackathon", "Agentic AI Engineer, AI Engineering")).toEqual(["ai-agents"]);
    expect(tagTopics("Build a RAG chatbot with LLMs")).toEqual(["llms", "rag"]);
    expect(tagTopics("Cloudathon", "Machine Learning Concepts, Internet of Things")).toEqual(["machine-learning"]);
  });
  it("does not mistake ordinary words for acronyms", () => {
    expect(tagTopics("Bring 500 ml water; rag-and-bone market tour")).toEqual([]);
  });
  it("knows when a listing is about AI even without a specific topic", () => {
    expect(mentionsAI("Artificial Intelligence (AI)")).toBe(true);
    expect(mentionsAI("Business plan competition for marketing students")).toBe(false);
  });
});

describe("duplicate detection", () => {
  const base = { title: "Smart India Hackathon 2026", organizer: "AICTE", city: "Delhi", endsAt: new Date("2026-12-20") };

  it("scores near-identical listings of the same event above the review threshold", () => {
    const other = { ...base, title: "Smart India Hackathon - 2026", endsAt: new Date("2026-12-21") };
    expect(titleSimilarity(base.title, other.title)).toBe(1);
    expect(duplicateScore(base, other).score).toBeGreaterThanOrEqual(DUPLICATE_REVIEW_THRESHOLD);
  });

  it("keeps different editions apart even with the same name", () => {
    const nextYear = { ...base, title: "Smart India Hackathon 2027", endsAt: new Date("2027-12-20") };
    expect(duplicateScore(base, nextYear).score).toBeLessThan(DUPLICATE_REVIEW_THRESHOLD);
  });

  it("keeps unrelated events apart", () => {
    const other = { title: "Cloudathon", organizer: "SECE", city: "Coimbatore", endsAt: new Date("2026-12-20") };
    expect(duplicateScore(base, other).score).toBeLessThan(0.4);
  });
});

describe("change detection", () => {
  it("reports changed tracked fields, including numbers stored as strings and dates", () => {
    const changes = diffFields(
      { title: "A", prizePoolAmount: "50000.00", endsAt: new Date("2026-12-20T10:00:00Z"), isFree: true, venue: null },
      { title: "A", prizePoolAmount: 50000, endsAt: new Date("2026-12-22T10:00:00Z"), isFree: true, venue: "IIT Madras" },
    );
    expect(changes.map((c) => c.field)).toEqual(["venue", "endsAt"]);
  });

  it("reports a moved, a new and a removed deadline", () => {
    const changes = diffDeadlines(
      [
        { type: "registration", dueAt: new Date("2026-12-20T00:00:00Z") },
        { type: "idea", dueAt: new Date("2026-12-25T00:00:00Z") },
      ],
      [
        { type: "registration", dueAt: new Date("2026-12-27T00:00:00Z") },
        { type: "final_submission", dueAt: new Date("2027-01-05T00:00:00Z") },
      ],
    );
    expect(changes.map((c) => c.field).sort()).toEqual(["deadline:final_submission", "deadline:idea", "deadline:registration"]);
  });

  it("reports nothing when nothing changed", () => {
    const d = new Date("2026-12-20T00:00:00Z");
    expect(diffFields({ title: "A", endsAt: d }, { title: "A", endsAt: new Date(d) })).toEqual([]);
    expect(diffDeadlines([{ type: "registration", dueAt: d }], [{ type: "registration", dueAt: new Date(d) }])).toEqual([]);
  });
});

import { parseDateRange, parseLocalDateTime } from "../src";

describe("parseLocalDateTime (conference deadlines)", () => {
  it("handles Anywhere on Earth, fixed UTC offsets and UTC itself", () => {
    expect(parseLocalDateTime("2026-05-15 23:59:59", "AoE")?.date.toISOString()).toBe("2026-05-16T11:59:59.000Z");
    expect(parseLocalDateTime("2026-05-15 23:59:59", "UTC-12")?.date.toISOString()).toBe("2026-05-16T11:59:59.000Z");
    expect(parseLocalDateTime("2026-05-07 11:59:59", "UTC+0")?.date.toISOString()).toBe("2026-05-07T11:59:59.000Z");
    expect(parseLocalDateTime("2026-05-07 08:00:00", "UTC+8")?.date.toISOString()).toBe("2026-05-07T00:00:00.000Z");
  });
  it("follows daylight saving for Pacific Time", () => {
    expect(parseLocalDateTime("2026-07-01 23:59:59", "PT")?.date.toISOString()).toBe("2026-07-02T06:59:59.000Z"); // PDT, UTC-7
    expect(parseLocalDateTime("2026-01-15 23:59:59", "PT")?.date.toISOString()).toBe("2026-01-16T07:59:59.000Z"); // PST, UTC-8
  });
  it("refuses TBD and unknown zones instead of guessing", () => {
    expect(parseLocalDateTime("TBD", "AoE")).toBeNull();
    expect(parseLocalDateTime("2026-05-07 11:59:59", "Mars/Olympus")).toBeNull();
  });
});

describe("parseDateRange (conference dates)", () => {
  it("reads common forms", () => {
    expect(parseDateRange("December 11-13, 2024")).toEqual({ start: new Date("2024-12-11T12:00:00Z"), end: new Date("2024-12-13T12:00:00Z") });
    expect(parseDateRange("May 30 - June 3, 2027")).toEqual({ start: new Date("2027-05-30T12:00:00Z"), end: new Date("2027-06-03T12:00:00Z") });
    expect(parseDateRange("July 12, 2027")?.start.toISOString()).toBe("2027-07-12T12:00:00.000Z");
    expect(parseDateRange("December 30 - January 2, 2027")?.start.toISOString()).toBe("2026-12-30T12:00:00.000Z");
  });
  it("returns null for complicated text rather than guessing", () => {
    expect(parseDateRange("December 8-10 (Sydney), December 9-11 (Atlanta and Paris), 2026")).toBeNull();
    expect(parseDateRange("TBD")).toBeNull();
  });
});

describe("diffDeadlines with several rounds", () => {
  it("keeps same-type deadlines apart by their label", () => {
    const d = (label: string, iso: string) => ({ type: "final_submission", label, dueAt: new Date(iso) });
    const changes = diffDeadlines([d("Paper (round 1)", "2026-01-01T00:00:00Z"), d("Paper (round 2)", "2026-03-01T00:00:00Z")], [d("Paper (round 1)", "2026-01-01T00:00:00Z"), d("Paper (round 2)", "2026-03-08T00:00:00Z")]);
    expect(changes.map((c) => c.field)).toEqual(["deadline:final_submission|Paper (round 2)"]);
  });
});
