import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@radar/core";
import { DisallowedPathError, kaggleAdapter, normalizeKaggle, parseReward } from "../src";
import page from "./fixtures/kaggle/list-page.json";

const NOW = new Date("2026-12-16T06:00:00Z");
const asEvent = (r: ReturnType<typeof normalizeKaggle>) => {
  if ("skip" in r) throw new Error(`skipped: ${r.skip}`);
  return r as NormalizedEvent;
};

describe("Kaggle adapter (SDK-shaped test data)", () => {
  it("maps a featured competition: online, free, cash reward, deadlines", () => {
    const e = asEvent(normalizeKaggle(page.competitions[0], { now: NOW }));
    expect(e).toMatchObject({
      externalId: "example-llm-reasoning-challenge",
      categorySlug: "ai-ml-challenges",
      format: "online",
      isFree: true,
      registrationFeeAmount: 0,
      prizePoolAmount: 50000,
      prizePoolCurrency: "USD",
      prizeStatus: "known",
      teamMax: 5,
      organizer: "Example Org",
      registrationOpen: true,
    });
    expect(e.deadlines.map((d) => d.type)).toEqual(["registration", "other", "final_submission"]);
    expect(e.topicSlugs).toEqual(expect.arrayContaining(["machine-learning", "llms", "nlp"]));
    expect(e.description).toContain("Reward: $50,000");
  });

  it("treats non-cash rewards as no cash amount, without inventing one", () => {
    const e = asEvent(normalizeKaggle(page.competitions[1], { now: NOW }));
    expect(e.prizePoolAmount).toBeNull();
    expect(e.prizeStatus).toBe("unknown");
    expect(e.description).toContain("Reward: Swag");
    expect(e.organizer).toBe("kaggle");
  });

  it("skips competitions whose deadline has passed", () => {
    expect(normalizeKaggle(page.competitions[2], { now: NOW })).toEqual({ skip: "deadline passed" });
  });

  it("reads reward strings", () => {
    expect(parseReward("$1,000,000")).toEqual({ amount: 1000000, currency: "USD" });
    expect(parseReward("25,000 Usd")).toEqual({ amount: 25000, currency: "USD" });
    expect(parseReward("Knowledge")).toBeNull();
    expect(parseReward(null)).toBeNull();
  });

  it("only links to kaggle.com", () => {
    const e = asEvent(normalizeKaggle({ ...page.competitions[0], url: "javascript:alert(1)" }, { now: NOW }));
    expect(e.sourceUrl).toBe("https://www.kaggle.com/competitions/example-llm-reasoning-challenge");
  });

  it("needs a token, and sends it only as a header to the one API endpoint", async () => {
    expect(kaggleAdapter.configProblem!({})).toMatch(/KAGGLE_API_TOKEN/);
    expect(kaggleAdapter.configProblem!({ KAGGLE_API_TOKEN: "KGAT_x" })).toBeNull();
    expect(kaggleAdapter.configProblem!({ KAGGLE_USERNAME: "u", KAGGLE_KEY: "k" })).toBeNull();

    const sent: { url: string; auth: string | null; body: string }[] = [];
    const http = kaggleAdapter.createHttp({
      env: { KAGGLE_API_TOKEN: "KGAT_test" },
      sleep: async () => {},
      fetchImpl: (async (u: string | URL, init?: RequestInit) => {
        sent.push({ url: String(u), auth: new Headers(init?.headers).get("authorization"), body: String(init?.body) });
        return new Response(JSON.stringify(page), { status: 200 });
      }) as typeof fetch,
    });
    const refs: string[] = [];
    for await (const l of kaggleAdapter.fetchListings(http)) refs.push(l.externalId);
    expect(refs).toHaveLength(3);
    expect(sent).toHaveLength(1); // empty nextPageToken: no second page
    expect(sent[0]!.auth).toBe("Bearer KGAT_test");
    expect(JSON.parse(sent[0]!.body)).toMatchObject({ group: "COMPETITION_LIST_TAB_GENERAL", pageSize: 50 });
    expect(() => http.assertAllowed(new URL("https://www.kaggle.com/competitions"))).toThrow(DisallowedPathError);
  });

  it("supports legacy username + key", () => {
    const seen: string[] = [];
    const http = kaggleAdapter.createHttp({
      env: { KAGGLE_USERNAME: "asha", KAGGLE_KEY: "secret" },
      sleep: async () => {},
      fetchImpl: (async (_u: string | URL, init?: RequestInit) => {
        seen.push(new Headers(init?.headers).get("authorization") ?? "");
        return new Response(JSON.stringify({ competitions: [] }), { status: 200 });
      }) as typeof fetch,
    });
    return (async () => {
      for await (const _ of kaggleAdapter.fetchListings(http)) void _;
      expect(seen[0]).toBe(`Basic ${Buffer.from("asha:secret").toString("base64")}`);
    })();
  });
});
