import { describe, expect, it } from "vitest";
import fixture from "./fixtures/unstop-hackathons-page1.json";
import { DisallowedPathError, HttpError, PoliteHttp, normalizeUnstop, unstopAdapter } from "../src";
import type { NormalizedEvent } from "@radar/core";

const items = fixture.data.data;
const byId = (id: number) => items.find((i) => i.id === id)!;
const asEvent = (r: ReturnType<typeof normalizeUnstop>) => {
  if ("skip" in r) throw new Error(`skipped: ${r.skip}`);
  return r as NormalizedEvent;
};

describe("normalizeUnstop (real recorded listings)", () => {
  it("maps an online AI hackathon", () => {
    const e = asEvent(normalizeUnstop(byId(1867476)));
    expect(e).toMatchObject({
      externalId: "1867476",
      title: "Ai Agent Sprint Hackathon",
      categorySlug: "hackathons",
      organizer: "Product Space",
      format: "online",
      city: null,
      venue: null,
      isFree: true,
      registrationFeeAmount: 0,
      feeStatus: "known",
      teamMin: 1,
      teamMax: 2,
      registrationOpen: true,
      startsAt: null,
      prizePoolAmount: 100000,
      prizePoolCurrency: "INR",
      prizeStatus: "known",
      sourceUrl: "https://unstop.com/hackathons/ai-agent-sprint-hackathon-product-space-1867476",
    });
    expect(e.topicSlugs).toContain("ai-agents");
    expect(e.eligibility).toContain("Undergraduate");
    expect(e.description).toContain("Kickoff Session");
    expect(e.description).not.toContain("<");
  });

  it("keeps registration-close time when given, and marks midnight opening as date-only", () => {
    const e = asEvent(normalizeUnstop(byId(1867476)));
    const open = e.deadlines.find((d) => d.type === "registration_open")!;
    const close = e.deadlines.find((d) => d.type === "registration")!;
    expect(open.timeKnown).toBe(false);
    expect(close.timeKnown).toBe(true);
    expect(close.dueAt.toISOString()).toBe("2026-12-27T18:29:00.000Z"); // 23:59 IST
    // End date equals registration close here, so no separate "event_end" deadline.
    expect(e.deadlines.some((d) => d.type === "event_end")).toBe(false);
  });

  it("maps an in-person paid hackathon with its city, and adds the separate end date", () => {
    const e = asEvent(normalizeUnstop(byId(1858130)));
    expect(e).toMatchObject({
      title: "Cloudathon",
      format: "offline",
      venue: "Sri Eshwar College of Engineering",
      city: "Coimbatore",
      state: "Tamil Nadu",
      country: "India",
      isFree: false,
      registrationFeeAmount: null, // paid, but the amount isn't in the listing: not guessed
      feeStatus: "unknown",
      teamMin: 5,
      teamMax: 6,
      prizePoolAmount: 35000,
    });
    expect(e.topicSlugs).toContain("machine-learning");
    expect(e.deadlines.map((d) => d.type)).toEqual(["registration_open", "registration", "event_end"]);
  });

  it("skips listings that never mention AI/ML", () => {
    expect(normalizeUnstop(byId(1867112))).toEqual({ skip: "not about AI/ML" });
    expect(normalizeUnstop(byId(1858769))).toEqual({ skip: "not about AI/ML" });
  });

  it("re-checks status because Unstop ignores filters it doesn't understand", () => {
    // A copy of a real listing with its status changed, as Unstop returns closed ones when a filter is ignored.
    expect(normalizeUnstop({ ...byId(1867476), status: "EXPIRED" })).toEqual({ skip: "status EXPIRED" });
  });

  it("leaves the prize unknown when there are no cash prizes", () => {
    const e = asEvent(normalizeUnstop({ ...byId(1867476), prizes: [] }));
    expect(e.prizePoolAmount).toBeNull();
    expect(e.prizeStatus).toBe("unknown");
  });

  it("only links to Unstop itself, whatever the listing's URL field says", () => {
    const e = asEvent(normalizeUnstop({ ...byId(1867476), seo_url: "javascript:alert(1)" }));
    expect(e.sourceUrl).toBe("https://unstop.com/hackathons/ai-agent-sprint-hackathon-product-space-1867476");
  });

  it("refuses a listing with a broken shape instead of guessing", () => {
    expect(() => normalizeUnstop({ id: "abc", title: "" })).toThrow();
  });
});

describe("PoliteHttp", () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

  it("only requests the allowed public listing path", async () => {
    const http = unstopAdapter.createHttp({ fetchImpl: async () => ok({}), sleep: async () => {} });
    await expect(http.getJson("/api/public/opportunity/search-result?opportunity=hackathons")).resolves.toEqual({});
    await expect(http.getJson("/api/get-attachment/1")).rejects.toBeInstanceOf(DisallowedPathError);
    await expect(http.getJson("/api/public/opportunity/search-result")).rejects.toBeInstanceOf(DisallowedPathError);
    await expect(http.getJson("https://devpost.com/api/hackathons?x=1")).rejects.toBeInstanceOf(DisallowedPathError);
  });

  it("identifies itself and waits between requests", async () => {
    const seen: string[] = [];
    const waits: number[] = [];
    const http = new PoliteHttp({
      origin: "https://example.test",
      allowedUrls: [/^https:\/\/example\.test\/ok/],
      minIntervalMs: 2000,
      fetchImpl: async (_u, init) => {
        seen.push(new Headers(init?.headers).get("user-agent") ?? "");
        return ok({});
      },
      sleep: async (ms) => void waits.push(ms),
    });
    await http.getJson("/ok");
    await http.getJson("/ok");
    expect(seen[0]).toMatch(/AIOpportunityRadar/);
    expect(waits.length).toBe(1);
    expect(waits[0]).toBeGreaterThan(1500);
  });

  it("retries 429 and 5xx, honours Retry-After, then gives up", async () => {
    const statuses = [429, 503, 200];
    const waits: number[] = [];
    const http = new PoliteHttp({
      origin: "https://example.test",
      allowedUrls: [/^https:\/\/example\.test\/ok/],
      minIntervalMs: 0,
      fetchImpl: async () => {
        const s = statuses.shift()!;
        return s === 200 ? ok({ done: true }) : new Response("busy", { status: s, headers: s === 429 ? { "retry-after": "7" } : {} });
      },
      sleep: async (ms) => void waits.push(ms),
    });
    await expect(http.getJson("/ok")).resolves.toEqual({ done: true });
    expect(waits).toContain(7000);

    const failing = new PoliteHttp({
      origin: "https://example.test",
      allowedUrls: [/^https:\/\/example\.test\/ok/],
      minIntervalMs: 0,
      retries: 2,
      fetchImpl: async () => new Response("down", { status: 500 }),
      sleep: async () => {},
    });
    await expect(failing.getJson("/ok")).rejects.toBeInstanceOf(HttpError);
    expect(failing.requests).toBe(3);
  });

  it("keeps its defaults when options are passed as undefined (as the worker does)", async () => {
    let calls = 0;
    const http = unstopAdapter.createHttp({
      sleep: undefined,
      fetchImpl: async () => (calls++ === 0 ? new Response("busy", { status: 503 }) : new Response("{}", { status: 200 })),
      minIntervalMs: 0,
    });
    // The retry must use the built-in wait (a few seconds), not crash on a missing function.
    await expect(http.getJson("/api/public/opportunity/search-result?x=1")).resolves.toEqual({});
  }, 10_000);

  it("does not retry a 404", async () => {
    const http = new PoliteHttp({
      origin: "https://example.test",
      allowedUrls: [/^https:\/\/example\.test\/ok/],
      minIntervalMs: 0,
      fetchImpl: async () => new Response("nope", { status: 404 }),
      sleep: async () => {},
    });
    await expect(http.getJson("/ok")).rejects.toBeInstanceOf(HttpError);
    expect(http.requests).toBe(1);
  });
});

describe("unstopAdapter.fetchListings", () => {
  it("pages through results, stops at the last page and never yields a listing twice", async () => {
    const requested: string[] = [];
    const page = (n: number, last: number, ids: number[]) => ({ data: { current_page: n, last_page: last, data: ids.map((id) => ({ ...byId(1867476), id })) } });
    const http = unstopAdapter.createHttp({
      sleep: async () => {},
      fetchImpl: async (u) => {
        const url = new URL(String(u));
        requested.push(url.search);
        const type = url.searchParams.get("opportunity");
        const p = Number(url.searchParams.get("page"));
        const body = type === "hackathons" ? (p === 1 ? page(1, 2, [1, 2]) : page(2, 2, [2, 3])) : page(1, 1, []);
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    const ids: string[] = [];
    for await (const l of unstopAdapter.fetchListings(http)) ids.push(l.externalId);
    expect(ids).toEqual(["1", "2", "3"]);
    expect(requested).toHaveLength(3); // hackathons p1, p2, competitions p1
    expect(requested.every((q) => q.includes("oppstatus=open"))).toBe(true);
  });
});
