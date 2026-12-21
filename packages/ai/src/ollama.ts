// Ollama: a free local model server (https://ollama.com). The request goes only to your own PC.
// Uses structured outputs: the JSON schema is passed in `format`, so the model can only produce matching JSON.
import { AiError, jsonSchemaOf, parseOutput, withTimeout, type AiProvider, type FetchLike, type JsonRequest } from "./provider";

export interface OllamaOptions {
  baseUrl?: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

export class OllamaProvider implements AiProvider {
  readonly name = "ollama" as const;
  readonly model: string;
  private baseUrl: string;
  private timeoutMs: number;
  private fetchImpl: FetchLike;

  constructor(o: OllamaOptions) {
    this.model = o.model;
    this.baseUrl = (o.baseUrl ?? "http://localhost:11434").replace(/\/+$/, "");
    // Local models on a laptop CPU can be slow; allow a few minutes for one listing.
    this.timeoutMs = o.timeoutMs ?? 180_000;
    this.fetchImpl = o.fetchImpl ?? fetch;
  }

  private notRunning() {
    return new AiError(`Ollama isn't running at ${this.baseUrl}. Open the Ollama app (or run "ollama serve"), or set AI_PROVIDER=none in .env.`);
  }

  private notInstalled() {
    return new AiError(`The model "${this.model}" isn't downloaded. Run: ollama pull ${this.model}  (or set OLLAMA_MODEL in .env to one listed by "ollama list").`, false);
  }

  async check() {
    let res: Response;
    try {
      res = await withTimeout(5_000, (signal) => this.fetchImpl(`${this.baseUrl}/api/tags`, { signal }));
    } catch {
      return { ok: false as const, problem: this.notRunning().message };
    }
    if (!res.ok) return { ok: false as const, problem: `Ollama answered HTTP ${res.status} at ${this.baseUrl}.` };
    const body = (await res.json().catch(() => ({}))) as { models?: { name?: string; model?: string }[] };
    const names = (body.models ?? []).flatMap((m) => [m.name, m.model]).filter(Boolean) as string[];
    const want = this.model.includes(":") ? this.model : `${this.model}:latest`;
    if (!names.includes(this.model) && !names.includes(want)) return { ok: false as const, problem: this.notInstalled().message };
    return { ok: true as const };
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    const format = jsonSchemaOf(req.schema);
    let res: Response;
    try {
      res = await withTimeout(this.timeoutMs, (signal) =>
        this.fetchImpl(`${this.baseUrl}/api/chat`, {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: this.model,
            stream: false,
            format,
            options: { temperature: 0, num_predict: req.maxTokens ?? 1024 },
            messages: [
              { role: "system", content: req.system },
              // Ollama recommends also showing the schema in the prompt to ground the model.
              { role: "user", content: `${req.prompt}\n\nReply with JSON matching this schema:\n${JSON.stringify(format)}` },
            ],
          }),
        }),
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new AiError(`Ollama took longer than ${Math.round(this.timeoutMs / 1000)} s. Try a smaller model.`);
      throw this.notRunning();
    }
    const text = await res.text();
    if (res.status === 404 && /not found/i.test(text)) throw this.notInstalled();
    if (!res.ok) throw new AiError(`Ollama answered HTTP ${res.status}: ${text.slice(0, 200)}`);
    let body: { message?: { content?: string } };
    try {
      body = JSON.parse(text);
    } catch {
      throw new AiError("Ollama sent a reply that isn't JSON");
    }
    return parseOutput(req.schema, body.message?.content ?? "", "Ollama");
  }
}
