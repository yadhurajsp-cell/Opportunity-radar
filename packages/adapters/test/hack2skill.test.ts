import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@radar/core";
import { DisallowedPathError, extractDetail, hack2skillAdapter, normalizeHack2skill, parsePrize } from "../src";
import listFixture from "./fixtures/hack2skill/event-list.json";
import detailFixture from "./fixtures/hack2skill/event-details.json";

const NOW = new Date("2026-12-17T06:00:00Z");
const robotsText = readFileSync(path.join(import.meta.dirname, "fixtures/hack2skill/robots.txt"), "utf8");
const details = detailFixture as unknown as Record<string, Record<string, unknown>>;

/** A stand-in Hack2Skill serving the recorded listing, the recorded details and their robots.txt. */
function fakeSite(robots = robotsText) {
  const calls: string[] = [];
  const f = (async (u: string | URL) => {
    const url = String(u);
    calls.push(url);
    if (url.endsWith("/robots.txt")) return new Response(robots, { status: 200 });
    if (url.includes("/public/event/list")) return new Response(JSON.stringify(listFixture), { status: 200 });
    const slug = /\/api\/v1\/event\/([^/]+)\/event-details/.exec(url)?.[1];
    const d = slug && details[decodeURIComponent(slug)];
    // Served in the API's own shape, so extractDetail() is exercised on the way through.
    if (!d) return new Response("{}", { status: 404 });
    return new Response(
      JSON.stringify({
        data: {
          type: d.type,
          submissionStart: d.submissionStart,
          submissionEnd: d.submissionEnd,
          sections: [
            {
              type: "OVERVIEW",
              category: [
                { type: "TITLE", isHidden: false, data: [{ description: d.description }] },
                { type: "ELIGIBILTY", isHidden: false, data: [{ prize: d.prize, currency: d.currency, eligibility: d.eligibility }] },
              ],
            },
            { type: "ABOUT", isHidden: false, category: [{ data: [{ description: `<p>${d.about}</p>` }] }] },
          ],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;
  return { f, calls };
}

async function collect(robots?: string) {
  const { f, calls } = fakeSite(robots);
  const http = hack2skillAdapter.createHttp({ fetchImpl: f, sleep: async () => {} });
  const out = [];
  for await (const l of hack2skillAdapter.fetchListings(http)) out.push(l);
  return { out, calls };
}

const asEvent = (r: ReturnType<typeof normalizeHack2skill>) => {
  if ("skip" in r) throw new Error(`skipped: ${r.skip}`);
  return r as NormalizedEvent;
};

describe("Hack2Skill (recorded from the live public API)", () => {
  it("reads the listing, fetches details, and keeps only AI/ML events", async () => {
    const { out } = await collect();
    expect(out).toHaveLength(6); // 4 flagship + 2 community, from both groups of the response

    const kept: string[] = [];
    const skipped: Record<string, string> = {};
    for (const l of out) {
      const r = normalizeHack2skill(l.raw, { now: NOW });
      if ("skip" in r) skipped[(l.raw as { listing: { eventUrl: string } }).listing.eventUrl] = r.skip;
      else kept.push(r.title);
    }
    // Three of the six recorded events had already closed by this date, and they are dropped before anything else.
    expect(kept.sort()).toEqual(["Agentic Architect Accelerator India", "IRYS Presents Prove & Build", "NEST 3.0"]);
    expect(skipped).toEqual({
      watchfacedesignchallenge2026: "already closed",
      codeverse2025: "already closed",
      "fit_fest-hackathon-2026": "already closed",
    });
  });

  it("maps a hackathon's facts, deadlines and links", async () => {
    const { out } = await collect();
    const raw = out.find((l) => (l.raw as { listing: { eventUrl: string } }).listing.eventUrl === "nest3")!.raw;
    const e = asEvent(normalizeHack2skill(raw, { now: NOW }));
    expect(e).toMatchObject({
      title: "NEST 3.0",
      categorySlug: "hackathons",
      sourceUrl: "https://hack2skill.com/event/nest3",
      registrationUrl: "https://hack2skill.com/event/nest3",
      format: "hybrid",
      isFree: true,
      registrationFeeAmount: 0,
      feeStatus: "known",
      registrationOpen: true,
    });
    expect(e.description).toContain("Solve a real Novartis problem with AI");
    expect(e.deadlines.map((d) => d.label)).toEqual(["Registration opens", "Registration closes", "Submission deadline"]);
    expect(e.deadlines[1]!.dueAt.toISOString()).toBe("2027-01-24T18:29:00.000Z");
    expect(e.endsAt?.toISOString()).toBe("2027-01-31T18:29:00.000Z");
    // Their prize field says "Coming Soon!", which is not a prize.
    expect(e.prizePoolAmount).toBeNull();
    expect(e.prizeStatus).toBe("unknown");
  });

  it("never stores the site's template text as a description", async () => {
    const { out } = await collect();
    const raw = out.find((l) => (l.raw as { listing: { eventUrl: string } }).listing.eventUrl === "agentic-architect-accelerator-in")!.raw;
    const e = asEvent(normalizeHack2skill(raw, { now: NOW }));
    // Its title description is Lorem ipsum and its About section is empty, so it gets no description at all.
    expect(e.description).toBeNull();
    expect(e.topicSlugs).toContain("ai-agents");
    expect(e.categorySlug).toBe("hackathons"); // their type is the generic "EVENT"
  });

  it("skips the events their robots.txt asks crawlers to leave alone, and never requests them", async () => {
    const blocking = `${robotsText}\nDisallow: /event/nest3\n`; // constructed for this test, not a recording
    const { out, calls } = await collect(blocking);
    expect(out.map((l) => (l.raw as { listing: { eventUrl: string } }).listing.eventUrl)).not.toContain("nest3");
    expect(out).toHaveLength(5);
    expect(calls.some((u) => u.includes("/event/nest3/event-details"))).toBe(false);
  });

  it("still works when robots.txt can't be read, and only ever calls its two endpoints", async () => {
    const http = hack2skillAdapter.createHttp({
      fetchImpl: (async (u: string | URL) => (String(u).endsWith("/robots.txt") ? new Response("", { status: 500 }) : fakeSite().f(u)) ) as typeof fetch,
      sleep: async () => {},
    });
    const out = [];
    for await (const l of hack2skillAdapter.fetchListings(http)) out.push(l);
    expect(out).toHaveLength(6);
    expect(() => http.assertAllowed(new URL("https://hack2skill.com/api/v1/innovator/public/event/list?page=1&records=100"))).not.toThrow();
    expect(() => http.assertAllowed(new URL("https://hack2skill.com/api/v1/event/nest3/event-details"))).not.toThrow();
    expect(() => http.assertAllowed(new URL("https://hack2skill.com/organizer-dashboard"))).toThrow(DisallowedPathError);
    expect(() => http.assertAllowed(new URL("https://hack2skill.com/api/v1/auth/refresh-token"))).toThrow(DisallowedPathError);
  });

  it("reads prize text only when it is an amount", () => {
    expect(parsePrize("1 Lakh Rupees", "INR")).toEqual({ amount: 100_000, currency: "INR" });
    expect(parsePrize("₹1,50,000", "INR")).toEqual({ amount: 150_000, currency: "INR" });
    expect(parsePrize("5000", "USD")).toEqual({ amount: 5000, currency: "USD" });
    expect(parsePrize("Coming Soon!", "INR")).toBeNull();
    expect(parsePrize("Exciting prizes, certificates, recognition…", "INR")).toBeNull();
    expect(parsePrize("", "INR")).toBeNull();
  });

  it("respects sections the site marks hidden", () => {
    // Constructed response, to check the shape handling rather than the values.
    const hidden = {
      data: {
        type: "HACKATHON",
        sections: [
          { type: "OVERVIEW", category: [{ type: "ELIGIBILTY", isHidden: true, data: [{ prize: "₹50,000", eligibility: "Students" }] }] },
          { type: "ABOUT", isHidden: true, category: [{ data: [{ description: "<p>Secret</p>" }] }] },
        ],
      },
    };
    expect(extractDetail(hidden)).toMatchObject({ type: "HACKATHON", prize: undefined, eligibility: undefined, about: undefined });
    expect(extractDetail({})).toMatchObject({ type: undefined });
  });
});
