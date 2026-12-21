import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema as s, seedDatabase } from "@radar/db";
import { resetTestDatabase } from "@radar/db/testing";
import { AiError, type AiProvider, type JsonRequest } from "@radar/ai";
import { enrichPending, MAX_ATTEMPTS } from "../src/enrich";

let conn: ReturnType<typeof createDb>;
let db: ReturnType<typeof createDb>["db"];
const NOW = new Date("2026-12-16T06:00:00Z");

/** A stand-in model: answers from a function and counts calls. */
class FakeModel implements AiProvider {
  readonly name = "ollama" as const;
  readonly model = "fake:1b";
  calls: string[] = [];
  constructor(
    private answer: (prompt: string) => unknown,
    private ready: { ok: true } | { ok: false; problem: string } = { ok: true },
  ) {}
  async check() {
    return this.ready;
  }
  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    this.calls.push(req.prompt);
    return req.schema.parse(this.answer(req.prompt));
  }
}

const answer = (prompt: string) => ({
  summary: prompt.includes("Agents Jam") ? "An online hackathon for building AI agents." : "A listing about AI.",
  category: "hackathons",
  topics: ["ai-agents"],
  facts: prompt.includes("Agents Jam")
    ? [
        { field: "is_free", value: "true", quote: "No registration fee" },
        { field: "team_max", value: "6", quote: "teams of up to six" }, // not in the text: must be dropped
      ]
    : [],
});

async function addEvent(title: string, description: string, extra: Partial<typeof s.event.$inferInsert> = {}) {
  const [e] = await db.insert(s.event).values({ title, description, discoveredAt: NOW, ...extra }).returning({ id: s.event.id });
  return e!.id;
}

beforeAll(async () => {
  conn = createDb(await resetTestDatabase(), { max: 2 });
  db = conn.db;
  await seedDatabase(db);
});
beforeEach(async () => {
  await db.delete(s.event);
});
afterAll(async () => {
  await conn.client.end();
});

describe("AI reading", () => {
  it("stores checked results, keeps only quoted facts, and doesn't read the same text twice", async () => {
    const id = await addEvent("Agents Jam", "Build AI agents over a weekend, online. No registration fee. Teams of 2-4.");
    const model = new FakeModel(answer);

    const r1 = await enrichPending(db, model, { now: NOW });
    expect(r1).toMatchObject({ read: 1, succeeded: 1, failed: 0 });
    const [row] = await db.select().from(s.eventEnrichment).where(eq(s.eventEnrichment.eventId, id));
    expect(row).toMatchObject({
      status: "succeeded",
      provider: "ollama",
      model: "fake:1b",
      summary: "An online hackathon for building AI agents.",
      categorySlug: "hackathons",
      topicSlugs: ["ai-agents"],
      facts: { isFree: true },
    });
    expect(row!.evidence).toEqual([{ field: "is_free", value: true, quote: "No registration fee" }]);
    expect(row!.rejected).toEqual([{ what: "team_max = 6", reason: "quote not found in the listing" }]);

    const r2 = await enrichPending(db, model, { now: NOW });
    expect(r2).toMatchObject({ read: 0, upToDate: 1 });
    expect(model.calls).toHaveLength(1);

    // The source changes the description: read again.
    await db.update(s.event).set({ description: "Build AI agents online. No registration fee. Now with mentors." }).where(eq(s.event.id, id));
    expect(await enrichPending(db, model, { now: NOW })).toMatchObject({ read: 1, succeeded: 1 });
    expect(model.calls).toHaveLength(2);
  });

  it("skips events that have ended, and reads at most `limit` per run", async () => {
    await addEvent("Old", "AI thing", { endsAt: new Date("2026-01-01") });
    for (const n of [1, 2, 3]) await addEvent(`New ${n}`, "AI thing");
    const model = new FakeModel(answer);
    expect(await enrichPending(db, model, { now: NOW, limit: 2 })).toMatchObject({ considered: 3, read: 2 });
    expect(await enrichPending(db, model, { now: NOW, limit: 2 })).toMatchObject({ read: 1, upToDate: 2 });
  });

  it("stops at once with the setup problem instead of failing every listing", async () => {
    await addEvent("A", "AI thing");
    const off = new FakeModel(answer, { ok: false, problem: "Ollama isn't running at http://localhost:11434." });
    expect(await enrichPending(db, off, { now: NOW })).toMatchObject({ read: 0, stoppedBecause: expect.stringMatching(/isn't running/) });
    expect(await db.select().from(s.eventEnrichment)).toHaveLength(0);

    const notInstalled = new FakeModel(() => {
      throw new AiError('The model "x" isn\'t downloaded.', false);
    });
    expect(await enrichPending(db, notInstalled, { now: NOW })).toMatchObject({ read: 0, stoppedBecause: expect.stringMatching(/downloaded/) });
  });

  it("records a failed reading, retries it, and gives up after a few attempts", async () => {
    const id = await addEvent("Flaky", "AI thing");
    const flaky = new FakeModel(() => {
      throw new AiError("Ollama took longer than 180 s");
    });
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      expect(await enrichPending(db, flaky, { now: NOW })).toMatchObject({ read: 1, failed: 1 });
      const [row] = await db.select().from(s.eventEnrichment).where(eq(s.eventEnrichment.eventId, id));
      expect(row).toMatchObject({ status: "failed", attempts: i, error: expect.stringMatching(/longer than/) });
    }
    expect(await enrichPending(db, flaky, { now: NOW })).toMatchObject({ read: 0, upToDate: 1 });
  });
});
