import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAllowed, loadRobots, parseRobots } from "../src";

const AGENT = "AIOpportunityRadar/0.1 (student project; collects public event listings; respects robots.txt)";
const real = readFileSync(path.join(import.meta.dirname, "fixtures/hack2skill/robots.txt"), "utf8");

describe("robots.txt", () => {
  it("honours a real file: the listing pages are allowed, the named ones are not", () => {
    const r = parseRobots(real, AGENT);
    expect(isAllowed(r, "/event/nest3")).toBe(true);
    expect(isAllowed(r, "/api/v1/innovator/public/event/list?page=1")).toBe(true);
    expect(isAllowed(r, "/event/digithon2024")).toBe(false);
    expect(isAllowed(r, "/event/webengagetestinghackathon")).toBe(false);
    expect(isAllowed(r, "/event/preview/anything")).toBe(false);
    expect(isAllowed(r, "/organizer-dashboard")).toBe(false);
    expect(isAllowed(r, "/admin/users")).toBe(false);
  });

  it("prefers a group named for us over the catch-all", () => {
    const text = `User-agent: *\nDisallow: /\n\nUser-agent: AIOpportunityRadar\nAllow: /\nDisallow: /private\nCrawl-delay: 4`;
    const r = parseRobots(text, AGENT);
    expect(isAllowed(r, "/events")).toBe(true);
    expect(isAllowed(r, "/private/x")).toBe(false);
    expect(r.crawlDelaySeconds).toBe(4);
    // A different crawler would be shut out entirely.
    expect(isAllowed(parseRobots(text, "SomeOtherBot"), "/events")).toBe(false);
  });

  it("uses the longest matching rule, and lets Allow win a tie", () => {
    const r = parseRobots("User-agent: *\nDisallow: /a/\nAllow: /a/b/\nDisallow: /a/b/c/", AGENT);
    expect(isAllowed(r, "/a/x")).toBe(false);
    expect(isAllowed(r, "/a/b/x")).toBe(true);
    expect(isAllowed(r, "/a/b/c/x")).toBe(false);
    const tie = parseRobots("User-agent: *\nDisallow: /x\nAllow: /x", AGENT);
    expect(isAllowed(tie, "/x")).toBe(true);
  });

  it("understands wildcards, end anchors, comments and an empty Disallow", () => {
    const r = parseRobots("User-agent: *   # everyone\nDisallow: /*.pdf$\nDisallow: /search?*\nDisallow:", AGENT);
    expect(isAllowed(r, "/files/report.pdf")).toBe(false);
    expect(isAllowed(r, "/files/report.pdf.html")).toBe(true); // anchored to the end
    expect(isAllowed(r, "/search?q=ai")).toBe(false);
    expect(isAllowed(r, "/search")).toBe(true);
    expect(isAllowed(r, "/anything")).toBe(true); // the bare "Disallow:" withholds nothing
  });

  it("treats a missing or unreadable robots.txt as no rules, never as a blanket ban", async () => {
    const gone = (async () => new Response("Not found", { status: 404 })) as typeof fetch;
    expect(isAllowed(await loadRobots("https://example.test", gone, AGENT), "/anything")).toBe(true);
    const broken = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await loadRobots("https://example.test", broken, AGENT)).toEqual({ rules: [], crawlDelaySeconds: null });
    expect(isAllowed(parseRobots("", AGENT), "/anything")).toBe(true);
    // Rules written before any User-agent line belong to nobody.
    expect(isAllowed(parseRobots("Disallow: /\nUser-agent: *\nAllow: /", AGENT), "/x")).toBe(true);
  });

  it("sends our own user-agent when asking for robots.txt", async () => {
    let seen = "";
    const f = (async (u: string | URL, init?: RequestInit) => {
      seen = new Headers(init?.headers).get("user-agent") ?? "";
      expect(String(u)).toBe("https://example.test/robots.txt");
      return new Response("User-agent: *\nDisallow: /x", { status: 200 });
    }) as typeof fetch;
    expect(isAllowed(await loadRobots("https://example.test/", f, AGENT), "/x")).toBe(false);
    expect(seen).toBe(AGENT);
  });
});
