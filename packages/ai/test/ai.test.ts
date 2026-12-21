import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AiError, AnthropicProvider, enrichListing, OllamaProvider, providerFromEnv, type AiProvider } from "../src";

const taxonomy = {
  categories: [{ slug: "hackathons", name: "Hackathons" }, { slug: "conferences", name: "Conferences" }],
  topics: [{ slug: "ai-agents", name: "AI Agents" }, { slug: "llms", name: "Large Language Models" }],
};
const listing = {
  title: "Agents Build Night",
  organizer: "Example Club",
  description: "A one-night online hackathon to build AI agents with LLMs. Entry is free. Teams of up to 3.",
  eligibility: [],
  known: { format: null, isFree: null, teamMin: null, teamMax: null, eligibility: [], prizePoolAmount: null },
};

type Call = { url: string; body: any; headers: Headers };
function fake(reply: (c: Call) => Response) {
  const calls: Call[] = [];
  const f = (async (u: string | URL, init?: RequestInit) => {
    const c = { url: String(u), body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers) };
    calls.push(c);
    return reply(c);
  }) as typeof fetch;
  return { f, calls };
}

const modelAnswer = {
  summary: "An online overnight hackathon for building AI agents with LLMs.",
  category: "hackathons",
  topics: ["ai-agents", "llms"],
  facts: [
    { field: "is_free", value: "true", quote: "Entry is free" },
    { field: "team_max", value: "3", quote: "Teams of up to 3" },
    { field: "prize_pool", value: "$5000", quote: "Win $5000" },
  ],
};

describe("Ollama provider", () => {
  it("sends the schema as `format` to the local server and checks the answer", async () => {
    const { f, calls } = fake(() => new Response(JSON.stringify({ message: { content: JSON.stringify(modelAnswer) } })));
    const p = new OllamaProvider({ model: "qwen2.5:3b", fetchImpl: f });
    const r = await enrichListing(p, listing, taxonomy);
    expect(calls[0]!.url).toBe("http://localhost:11434/api/chat");
    expect(calls[0]!.body).toMatchObject({ model: "qwen2.5:3b", stream: false, options: { temperature: 0 } });
    expect(calls[0]!.body.format.properties.category.enum).toEqual(["hackathons", "conferences", "none"]);
    expect(calls[0]!.body.messages[1].content).toContain("Missing facts: format, is_free, team_min, team_max, eligibility, prize_pool");
    expect(r.summary).toMatch(/^An online overnight hackathon/);
    expect(r.facts).toEqual({ isFree: true, teamMax: 3 });
    expect(r.rejected).toEqual([{ what: "prize_pool = $5000", reason: "quote not found in the listing" }]);
  });

  it("explains a stopped server and a missing model in words the person can act on", async () => {
    const down = new OllamaProvider({ model: "qwen2.5:3b", fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch });
    await expect(down.generateJson({ system: "", prompt: "", schema: z.object({}) })).rejects.toThrow(/Ollama isn't running/);
    expect(await down.check()).toMatchObject({ ok: false, problem: expect.stringMatching(/isn't running/) });

    const { f } = fake((c) =>
      c.url.endsWith("/api/tags")
        ? new Response(JSON.stringify({ models: [{ name: "llama3.2:latest" }] }))
        : new Response(JSON.stringify({ error: 'model "qwen2.5:3b" not found, try pulling it first' }), { status: 404 }),
    );
    const missing = new OllamaProvider({ model: "qwen2.5:3b", fetchImpl: f });
    expect(await missing.check()).toMatchObject({ ok: false, problem: expect.stringMatching(/ollama pull qwen2\.5:3b/) });
    const err = await missing.generateJson({ system: "", prompt: "", schema: z.object({}) }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.retryable).toBe(false);
  });

  it("refuses output in the wrong shape", async () => {
    const { f } = fake(() => new Response(JSON.stringify({ message: { content: '{"summary": 5}' } })));
    await expect(enrichListing(new OllamaProvider({ model: "m", fetchImpl: f }), listing, taxonomy)).rejects.toThrow(/wrong shape/);
  });

  it("finds an installed model with or without the :latest tag", async () => {
    const { f } = fake(() => new Response(JSON.stringify({ models: [{ name: "llama3.2:latest" }] })));
    expect(await new OllamaProvider({ model: "llama3.2", fetchImpl: f }).check()).toEqual({ ok: true });
  });
});

describe("Claude provider", () => {
  it("forces a tool call with the schema and reads its input", async () => {
    const { f, calls } = fake(() => new Response(JSON.stringify({ content: [{ type: "tool_use", name: "record", input: modelAnswer }] })));
    const p = new AnthropicProvider({ apiKey: "sk-test", model: "claude-haiku-5-5", fetchImpl: f });
    const r = await enrichListing(p, listing, taxonomy);
    expect(calls[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0]!.headers.get("x-api-key")).toBe("sk-test");
    expect(calls[0]!.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(calls[0]!.body).toMatchObject({ model: "claude-haiku-5-5", tool_choice: { type: "tool", name: "record" } });
    expect(calls[0]!.body.tools[0].input_schema.type).toBe("object");
    expect(r.topicSlugs).toEqual(["ai-agents", "llms"]);
  });

  it("says plainly when the key is wrong or credit has run out", async () => {
    const bad = new AnthropicProvider({ apiKey: "x", model: "m", fetchImpl: fake(() => new Response("{}", { status: 401 })).f });
    await expect(bad.generateJson({ system: "", prompt: "", schema: z.object({}) })).rejects.toThrow(/ANTHROPIC_API_KEY/);
    const broke = new AnthropicProvider({
      apiKey: "x",
      model: "m",
      fetchImpl: fake(() => new Response('{"error":{"message":"Your credit balance is too low"}}', { status: 400 })).f,
    });
    await expect(broke.generateJson({ system: "", prompt: "", schema: z.object({}) })).rejects.toThrow(/no credit/);
  });
});

describe("choosing a provider from .env", () => {
  it("defaults to the free local model", () => {
    const p = providerFromEnv({}) as AiProvider;
    expect(p.name).toBe("ollama");
    expect(p.model).toBe("qwen2.5:3b");
  });
  it("can be turned off, or switched to Claude with a key", () => {
    expect(providerFromEnv({ AI_PROVIDER: "none" })).toBeNull();
    expect(() => providerFromEnv({ AI_PROVIDER: "anthropic" })).toThrow(/ANTHROPIC_API_KEY/);
    expect(providerFromEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" })?.model).toBe("claude-haiku-5-5");
    // A GitHub Actions step passing a secret that does not exist supplies an empty string,
    // not an absent variable. Treating that as a typo stopped a whole worker run once.
    for (const empty of ["", "   "]) {
      expect(() => providerFromEnv({ AI_PROVIDER: empty })).not.toThrow();
      expect(providerFromEnv({ AI_PROVIDER: empty })?.name).toBe(providerFromEnv({})?.name);
    }
    expect(providerFromEnv({ AI_PROVIDER: " NONE " })).toBeNull();
    // A real typo is still reported, rather than silently doing nothing.
    expect(() => providerFromEnv({ AI_PROVIDER: "gpt" })).toThrow(/must be ollama, anthropic or none/);
    expect(() => providerFromEnv({ AI_PROVIDER: "gpt" })).toThrow(/ollama, anthropic or none/);
  });
});
