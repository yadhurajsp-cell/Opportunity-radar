import { AnthropicProvider } from "./anthropic";
import { OllamaProvider } from "./ollama";
import type { AiProvider, FetchLike } from "./provider";

export * from "./provider";
export * from "./enrich";
export { OllamaProvider } from "./ollama";
export { AnthropicProvider } from "./anthropic";

/** Defaults: a small local model (about 2 GB, runs on an ordinary laptop CPU), and Claude's fastest, cheapest tier. */
export const DEFAULT_OLLAMA_MODEL = "qwen2.5:3b";
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

type Env = Record<string, string | undefined>;

/**
 * Picks the provider from .env. Nothing set means Ollama on this PC, the free option.
 * Returns null for AI_PROVIDER=none, and throws for settings that can't work.
 *
 * An empty value counts as not set. This matters in CI: a GitHub Actions step that passes an
 * optional secret gets an empty string when the secret does not exist, not an absent variable,
 * and treating that as a typo would stop a run that simply has no AI configured.
 */
export function providerFromEnv(env: Env = process.env, fetchImpl?: FetchLike): AiProvider | null {
  const choice = (env.AI_PROVIDER?.trim() || "ollama").toLowerCase();
  if (choice === "none" || choice === "off") return null;
  if (choice === "ollama")
    return new OllamaProvider({ baseUrl: env.OLLAMA_URL, model: env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL, fetchImpl });
  if (choice === "anthropic" || choice === "claude") {
    const apiKey = env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) throw new Error("AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY in .env (from console.anthropic.com).");
    return new AnthropicProvider({ apiKey, model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL, fetchImpl });
  }
  throw new Error(`AI_PROVIDER must be ollama, anthropic or none (got "${env.AI_PROVIDER}").`);
}
