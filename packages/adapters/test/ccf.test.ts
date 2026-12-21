import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@radar/core";
import { ccfAdapter, normalizeCcf, DisallowedPathError } from "../src";
import listing from "./fixtures/ccf/listing.json";

const dir = path.join(import.meta.dirname, "fixtures/ccf");
const yamlOf = (name: string) => readFileSync(path.join(dir, name), "utf8");
const NOW = new Date("2026-12-16T06:00:00Z");

/** A fake GitHub serving the recorded listing and the real YAML files. */
const fakeGithub = (async (u: string | URL) => {
  const url = String(u);
  if (url.startsWith("https://api.github.com/")) return new Response(JSON.stringify(listing.items), { status: 200 });
  const name = url.split("/").pop()!;
  return new Response(yamlOf(name), { status: 200 });
}) as typeof fetch;

async function allListings() {
  const http = ccfAdapter.createHttp({ fetchImpl: fakeGithub, sleep: async () => {} });
  const out = [];
  for await (const l of ccfAdapter.fetchListings(http)) out.push(l);
  return out;
}

async function edition(id: string) {
  const l = (await allListings()).find((x) => x.externalId === id);
  if (!l) throw new Error(`no ${id}`);
  return l.raw;
}
const asEvent = (r: ReturnType<typeof normalizeCcf>) => {
  if ("skip" in r) throw new Error(`skipped: ${r.skip}`);
  return r as NormalizedEvent;
};

describe("ccf-deadlines (real YAML from the repository)", () => {
  it("yields one listing per conference edition, never twice", async () => {
    const ids = (await allListings()).map((l) => l.externalId);
    expect(ids).toContain("cvpr27");
    expect(ids).toContain("nips26");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("maps CVPR 2027: AoE-style UTC-12 deadlines, dates, city, topics", async () => {
    const e = asEvent(normalizeCcf(await edition("cvpr27"), { now: NOW }));
    expect(e).toMatchObject({
      title: "CVPR 2027",
      categorySlug: "conferences",
      officialUrl: "https://cvpr.thecvf.com/Conferences/2027",
      format: "offline",
      city: "Seattle",
      state: "WA",
      country: "United States",
      prizeStatus: "unknown",
      isFree: null,
    });
    expect(e.startsAt?.toISOString()).toBe("2027-06-22T12:00:00.000Z");
    expect(e.endsAt?.toISOString()).toBe("2027-06-24T12:00:00.000Z");
    const paper = e.deadlines.find((d) => d.type === "final_submission")!;
    expect(paper.dueAt.toISOString()).toBe("2026-11-17T11:59:59.000Z"); // 23:59:59 at UTC-12
    expect(paper.timeKnown).toBe(true);
    expect(e.topicSlugs).toEqual(expect.arrayContaining(["computer-vision", "ai-research"]));
    expect(e.sourceUrl).toBe("https://github.com/ccfddl/ccf-deadlines/blob/main/conference/AI/cvpr.yml");
  });

  it("keeps a named submission round in the deadline label", async () => {
    const e = asEvent(normalizeCcf(await edition("acl27"), { now: NOW }));
    expect(e.deadlines.map((d) => d.label)).toContain("Paper deadline (ARR Submission)");
    expect(e.topicSlugs).toContain("nlp");
    expect(Math.max(...e.deadlines.map((d) => d.label?.length ?? 0))).toBeLessThanOrEqual(50);
  });

  it("keeps multi-city editions without inventing a single city or dates", async () => {
    const e = asEvent(normalizeCcf(await edition("nips26"), { now: NOW }));
    expect(e.city).toBeNull();
    expect(e.venue).toContain("Sydney, Australia");
    expect(e.startsAt).toBeNull(); // "December 8-10 (Sydney), December 9-11 (…)" is too complex to read safely
    expect(e.description).toContain("Dates: December 8-10 (Sydney)");
  });

  it("skips past editions", async () => {
    expect(normalizeCcf(await edition("cvpr24"), { now: NOW })).toEqual({ skip: "past edition" });
    expect(normalizeCcf(await edition("aaai21"), { now: NOW })).toEqual({ skip: "past edition" });
  });

  it("only requests the one listing and the conference/AI files", () => {
    const http = ccfAdapter.createHttp({ fetchImpl: fakeGithub, sleep: async () => {} });
    expect(() => http.assertAllowed(new URL("https://api.github.com/repos/ccfddl/ccf-deadlines/contents/conference/AI?ref=main"))).not.toThrow();
    expect(() => http.assertAllowed(new URL("https://raw.githubusercontent.com/ccfddl/ccf-deadlines/main/conference/AI/cvpr.yml"))).not.toThrow();
    expect(() => http.assertAllowed(new URL("https://raw.githubusercontent.com/ccfddl/ccf-deadlines/main/conference/DB/sigmod.yml"))).toThrow(DisallowedPathError);
    expect(() => http.assertAllowed(new URL("https://api.github.com/user"))).toThrow(DisallowedPathError);
  });
});
