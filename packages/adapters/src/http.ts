// A deliberately polite HTTP client for source adapters:
// - only requests URLs the adapter declared (and the source's terms and robots.txt allow),
// - identifies itself honestly,
// - waits between requests,
// - retries temporary failures with growing pauses, and honours Retry-After.

export class DisallowedPathError extends Error {}
export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
  ) {
    super(`HTTP ${status} from ${url}`);
  }
}

export interface PoliteHttpOptions {
  /** Base for relative paths, e.g. "https://unstop.com". */
  origin: string;
  /**
   * Full URLs (origin + path + query) the adapter may request.
   * Anything else is refused before a request is sent.
   */
  allowedUrls: RegExp[];
  /** Extra headers on every request, e.g. authorisation. */
  headers?: Record<string, string>;
  userAgent?: string;
  /** Minimum gap between two requests, in ms. */
  minIntervalMs?: number;
  timeoutMs?: number;
  retries?: number;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export const DEFAULT_USER_AGENT =
  "AIOpportunityRadar/0.1 (student project; collects public event listings; respects robots.txt)";

import { loadRobots, type RobotsRules } from "./robots";

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Resolved = Required<Omit<PoliteHttpOptions, "fetchImpl" | "sleep" | "headers">> & {
  headers: Record<string, string>;
  fetchImpl: typeof fetch;
  sleep: (ms: number) => Promise<void>;
};

export class PoliteHttp {
  private last = 0;
  private readonly o: Resolved;
  requests = 0;

  constructor(opts: PoliteHttpOptions) {
    // Ignore options passed as undefined, so they never replace the defaults.
    const given = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) as PoliteHttpOptions;
    this.o = {
      userAgent: process.env.RADAR_USER_AGENT || DEFAULT_USER_AGENT,
      minIntervalMs: 2000,
      timeoutMs: 20_000,
      retries: 3,
      headers: {},
      fetchImpl: globalThis.fetch.bind(globalThis),
      sleep: realSleep,
      ...given,
    };
  }

  /** How this client identifies itself, for robots.txt lookups. */
  get userAgent() {
    return this.o.userAgent;
  }

  /**
   * Reads this origin's robots.txt with the same fetch and user-agent as every other request.
   * Outside the URL allow-list on purpose: robots.txt is the file that says what the allow-list may contain.
   * A site that doesn't answer is treated as publishing no rules.
   */
  async loadRobots(): Promise<RobotsRules> {
    return loadRobots(this.o.origin, this.o.fetchImpl, this.o.userAgent, { timeoutMs: this.o.timeoutMs });
  }

  /** Throws unless the full URL matches one of the adapter's allowed URL patterns. */
  assertAllowed(url: URL) {
    if (url.protocol !== "https:") throw new DisallowedPathError(`${url.protocol} is not allowed`);
    const full = url.origin + url.pathname + url.search;
    if (!this.o.allowedUrls.some((p) => p.test(full))) {
      throw new DisallowedPathError(`${url.origin}${url.pathname} is not an allowed URL for this source`);
    }
  }

  getJson<T = unknown>(pathOrUrl: string): Promise<T> {
    return this.request<T>("GET", pathOrUrl, undefined, "json");
  }

  getText(pathOrUrl: string): Promise<string> {
    return this.request<string>("GET", pathOrUrl, undefined, "text");
  }

  postJson<T = unknown>(pathOrUrl: string, body: unknown): Promise<T> {
    return this.request<T>("POST", pathOrUrl, body, "json");
  }

  private async request<T>(method: "GET" | "POST", pathOrUrl: string, body: unknown, as: "json" | "text"): Promise<T> {
    const url = new URL(pathOrUrl, this.o.origin);
    this.assertAllowed(url);

    let attempt = 0;
    for (;;) {
      const wait = this.last + this.o.minIntervalMs - Date.now();
      if (this.last && wait > 0) await this.o.sleep(wait);
      this.last = Date.now();
      this.requests++;

      let res: Response;
      try {
        res = await this.o.fetchImpl(url, {
          method,
          headers: {
            "User-Agent": this.o.userAgent,
            Accept: as === "json" ? "application/json" : "*/*",
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...this.o.headers,
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(this.o.timeoutMs),
        });
      } catch (e) {
        if (attempt++ < this.o.retries) {
          await this.o.sleep(this.backoff(attempt));
          continue;
        }
        const cause = (e as Error & { cause?: { code?: string } }).cause?.code;
        throw new Error(`Could not reach ${url.host} (${cause ?? (e as Error).message})`);
      }

      if (res.ok) return (as === "json" ? await res.json() : await res.text()) as T;

      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt++ < this.o.retries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.o.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 120) * 1000 : this.backoff(attempt));
        continue;
      }
      throw new HttpError(res.status, url.origin + url.pathname);
    }
  }

  private backoff(attempt: number) {
    return Math.min(60_000, 2000 * 2 ** (attempt - 1));
  }
}
