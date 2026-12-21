// Claude through Anthropic's Messages API (paid per token; needs ANTHROPIC_API_KEY).
// The schema is given as a tool's input schema and the tool is forced, so the reply is that JSON object.
import { AiError, jsonSchemaOf, parseOutput, withTimeout, type AiProvider, type FetchLike, type JsonRequest } from "./provider";

const ENDPOINT = "https://api.anthropic.com/v1/messages";

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic" as const;
  readonly model: string;
  private apiKey: string;
  private timeoutMs: number;
  private fetchImpl: FetchLike;

  constructor(o: AnthropicOptions) {
    this.apiKey = o.apiKey;
    this.model = o.model;
    this.timeoutMs = o.timeoutMs ?? 60_000;
    this.fetchImpl = o.fetchImpl ?? fetch;
  }

  async check() {
    return this.apiKey ? { ok: true as const } : { ok: false as const, problem: "ANTHROPIC_API_KEY is missing from .env." };
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    let res: Response;
    try {
      res = await withTimeout(this.timeoutMs, (signal) =>
        this.fetchImpl(ENDPOINT, {
          method: "POST",
          signal,
          headers: {
            "content-type": "application/json",
            "x-api-key": this.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: this.model,
            max_tokens: req.maxTokens ?? 1024,
            temperature: 0,
            system: req.system,
            tools: [{ name: "record", description: "Record the result.", input_schema: jsonSchemaOf(req.schema) }],
            tool_choice: { type: "tool", name: "record" },
            messages: [{ role: "user", content: req.prompt }],
          }),
        }),
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new AiError("Claude took too long to answer");
      throw new AiError("Could not reach api.anthropic.com");
    }
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new AiError("Anthropic refused the API key. Check ANTHROPIC_API_KEY in .env.", false);
    if (res.status === 404) throw new AiError(`Anthropic doesn't know the model "${this.model}". Check ANTHROPIC_MODEL in .env.`, false);
    if (res.status === 400 && /credit|billing/i.test(text)) throw new AiError("The Anthropic account has no credit left. Add credit at console.anthropic.com.", false);
    if (!res.ok) throw new AiError(`Anthropic answered HTTP ${res.status}`);
    const body = JSON.parse(text) as { content?: { type: string; name?: string; input?: unknown }[] };
    const call = body.content?.find((c) => c.type === "tool_use" && c.name === "record");
    if (!call) throw new AiError("Claude didn't return the expected result");
    return parseOutput(req.schema, call.input, "Claude");
  }
}
