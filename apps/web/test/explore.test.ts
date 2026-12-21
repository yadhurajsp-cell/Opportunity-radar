import { describe, expect, it } from "vitest";
import { activeFilterChips, explore, exploreHref, parseExploreParams, PAGE_SIZE, sortCards } from "@/lib/events/explore";
import type { CardWithSlugs } from "@/lib/events/queries";

const NOW = new Date("2026-12-16T06:00:00Z");
const known = { categories: ["hackathons", "conferences"], topics: ["llms", "robotics"] };
const DAY = 86_400_000;

let nextId = 1;
function card(o: Partial<CardWithSlugs> & { title: string }): CardWithSlugs {
  return {
    id: nextId++,
    organizer: null,
    format: "online",
    city: null,
    categoryName: "Hackathons",
    categorySlug: "hackathons",
    prizePoolAmount: null,
    prizePoolCurrency: null,
    prizeStatus: "unknown",
    isFree: null,
    eligibility: [],
    teamMin: null,
    teamMax: null,
    startsAt: null,
    endsAt: null,
    discoveredAt: new Date("2026-12-01"),
    verified: true,
    officialUrl: null,
    sourceName: "Unstop",
    sourceUrl: "https://unstop.com/x",
    nextDeadline: null,
    topics: [],
    topicSlugs: [],
    summary: null,
    aiFilled: [],
    quality: { score: 50, label: "Sparse", gaps: [] },
    match: { score: 50, reasons: [], cautions: [] },
    point: null,
    distance: null,
    locationNote: null,
    reach: "yes",
    tracking: null,
    open: true,
    ...o,
  };
}

describe("reading filters from the address", () => {
  it("keeps known values, drops unknown or malformed ones", () => {
    const f = parseExploreParams(
      { q: "  agents ", cat: "hackathons,parties", topic: ["llms", "llms"], format: "online,teleport", sort: "random", page: "-3", from: "2027-01-01", to: "not-a-date", free: "1", where: "anywhere" },
      known,
    );
    expect(f).toMatchObject({ q: "agents", categories: ["hackathons"], topics: ["llms"], formats: ["online"], sort: "match", page: 1, from: "2027-01-01", to: null, freeOnly: true, where: "anywhere" });
  });

  it("writes short addresses and round-trips", () => {
    const f = parseExploreParams({}, known);
    expect(exploreHref(f)).toBe("/explore");
    const g = { ...f, q: "rag", topics: ["llms"], freeOnly: true, sort: "deadline" as const, page: 2 };
    expect(exploreHref(g)).toBe("/explore?q=rag&topic=llms&free=1&sort=deadline&page=2");
    expect(parseExploreParams(Object.fromEntries(new URLSearchParams(exploreHref(g).split("?")[1])), known)).toEqual(g);
  });
});

describe("filtering", () => {
  const cards = [
    card({ title: "Online LLM hack", topicSlugs: ["llms"], isFree: true, prizePoolAmount: "5000", nextDeadline: { label: "x", type: "registration", dueAt: new Date(NOW.getTime() + 2 * DAY), timeKnown: true } }),
    card({ title: "Robotics in person, near", format: "offline", topicSlugs: ["robotics"], reach: "yes", distance: { km: 40, from: "Pune", radiusKm: 100 }, point: { lat: 1, lon: 1 } }),
    card({ title: "Robotics in person, far", format: "offline", topicSlugs: ["robotics"], reach: "no", distance: { km: 900, from: "Pune", radiusKm: 100 }, point: { lat: 2, lon: 2 } }),
    card({ title: "Conference", categorySlug: "conferences", startsAt: new Date("2027-06-22T12:00:00Z"), match: { score: 70, reasons: [], cautions: ['Eligibility says "PhD scholars". Check you qualify'] } }),
  ];
  const base = parseExploreParams({}, known);
  const titles = (f: Partial<typeof base>) => explore(cards, { ...base, ...f }, NOW).items.map((c) => c.title);

  it("hides in-person events out of reach unless asked for anywhere", () => {
    expect(titles({})).not.toContain("Robotics in person, far");
    expect(titles({ where: "anywhere" })).toContain("Robotics in person, far");
  });
  it("filters by kind, topic, format, cost, prize and closing date", () => {
    expect(titles({ categories: ["conferences"] })).toEqual(["Conference"]);
    expect(titles({ topics: ["robotics"] })).toEqual(["Robotics in person, near"]);
    expect(titles({ formats: ["offline"], where: "anywhere" }).sort()).toEqual(["Robotics in person, far", "Robotics in person, near"]);
    expect(titles({ freeOnly: true })).toEqual(["Online LLM hack"]);
    expect(titles({ prizeOnly: true })).toEqual(["Online LLM hack"]);
    expect(titles({ closingSoon: true })).toEqual(["Online LLM hack"]);
  });
  it("hides eligibility mismatches on request, and needs a known start date for a date range", () => {
    expect(titles({ fitsMe: true })).not.toContain("Conference");
    expect(titles({ from: "2027-06-01", to: "2027-06-30" })).toEqual(["Conference"]);
    expect(titles({ from: "2027-07-01" })).toEqual([]);
  });
  it("counts what the map can and can't show", () => {
    const r = explore(cards, { ...base, where: "anywhere" }, NOW);
    expect(r.mapItems.map((c) => c.title).sort()).toEqual(["Robotics in person, far", "Robotics in person, near"]);
    expect(r.onlineCount).toBe(2);
  });
  it("names active filters with links that remove each one", () => {
    const chips = activeFilterChips({ ...base, topics: ["llms"], freeOnly: true }, { categories: {}, topics: { llms: "Large Language Models" } });
    expect(chips).toEqual([
      { label: "Large Language Models", href: "/explore?free=1" },
      { label: "Free", href: "/explore?topic=llms" },
    ]);
  });
});

describe("sorting and pages", () => {
  it("sorts by match, deadline, distance and newest", () => {
    const a = card({ title: "A", match: { score: 90, reasons: [], cautions: [] }, discoveredAt: new Date("2026-12-01") });
    const b = card({ title: "B", match: { score: 60, reasons: [], cautions: [] }, nextDeadline: { label: "x", type: "registration", dueAt: new Date(NOW.getTime() + DAY), timeKnown: true }, discoveredAt: new Date("2026-12-10") });
    const c = card({ title: "C", format: "offline", distance: { km: 12, from: "Pune", radiusKm: 50 }, discoveredAt: new Date("2026-12-05") });
    const d = card({ title: "D", format: "offline", distance: null });
    const order = (s: "match" | "deadline" | "distance" | "new") => sortCards([a, b, c, d], s).map((x) => x.title);
    expect(order("match")[0]).toBe("A");
    expect(order("deadline")[0]).toBe("B");
    expect(order("distance")).toEqual(["C", "A", "B", "D"]);
    expect(order("new")[0]).toBe("B");
  });

  it("splits into pages and clamps a page number past the end", () => {
    const many = Array.from({ length: PAGE_SIZE * 2 + 3 }, (_, i) => card({ title: `E${i}` }));
    const f = parseExploreParams({ page: "99" }, known);
    const r = explore(many, f, NOW);
    expect(r).toMatchObject({ total: PAGE_SIZE * 2 + 3, pages: 3, page: 3 });
    expect(r.items).toHaveLength(3);
  });
});
