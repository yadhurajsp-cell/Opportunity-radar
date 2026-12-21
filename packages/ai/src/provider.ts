// One small interface for "give me JSON that fits this schema", with two backends:
//   Ollama  (free, runs on your PC)            AI_PROVIDER=ollama
//   Claude  (Anthropic API, paid per token)    AI_PROVIDER=anthropic
//   off                                        AI_PROVIDER=none (rules only; nothing is sent anywhere)
import { z } from "zod";

export class AiError extends Error {
  constructor(
    message: string,
    /** false when retrying can't help (wrong key, model not installed) */
    readonly retryable = true,
  ) {
    super(message);
  }
}

export interface JsonRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
}

export interface AiProvider {
  readonly name: "ollama" | "anthropic";
  readonly model: string;
  generateJson<T>(req: JsonRequest<T>): Promise<T>;
  /** A cheap check that the provider is reachable and set up, with a message the person can act on. */
  check(): Promise<{ ok: true } | { ok: false; problem: string }>;
}

export type FetchLike = typeof fetch;

/** JSON Schema for a zod schema, without the keys some backends reject. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

/** Parses and validates model output; a mismatch is an AiError so the caller can record it. */
export function parseOutput<T>(schema: z.ZodType<T>, raw: unknown, who: string): T {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      throw new AiError(`${who} returned text that isn't JSON`);
    }
  }
  const r = schema.safeParse(value);
  if (!r.success) throw new AiError(`${who} returned JSON in the wrong shape: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
  return r.data;
}

export async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await run(ctl.signal);
  } finally {
    clearTimeout(t);
  }
}
