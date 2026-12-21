import type { NormalizedEvent } from "@radar/core";
import type { PoliteHttp } from "./http";

export interface FetchedListing {
  externalId: string;
  /** The listing exactly as the source returned it. Stored as a raw document. */
  raw: unknown;
}

export interface AdapterRunOptions {
  /** Upper bound on pages per run, so a source change can't make a run unbounded. */
  maxPages?: number;
  log?: (message: string) => void;
}

export interface HttpOverrides {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  env?: Record<string, string | undefined>;
}

/**
 * Every source implements this. An adapter is only registered after the source's
 * terms and robots.txt were checked (see SOURCE_STATUS.md).
 */
export interface SourceAdapter {
  slug: string;
  name: string;
  /** How often the scheduled worker runs it. `pnpm discover` ignores this. */
  runEveryHours: number;
  /**
   * true: facts come from the organiser's own platform (shown as "Verified · <source>").
   * false: a community-maintained list (shown as "Listed on <source>").
   */
  verifiedSource: boolean;
  /** Returns a human-readable reason when the adapter can't run yet (e.g. a missing API token), else null. */
  configProblem?(env?: Record<string, string | undefined>): string | null;
  /** Creates the HTTP client, restricted to the URLs this adapter may use. */
  createHttp(overrides?: HttpOverrides): PoliteHttp;
  /** Yields every current listing. Must not yield the same externalId twice in one run. */
  fetchListings(http: PoliteHttp, opts?: AdapterRunOptions): AsyncGenerator<FetchedListing>;
  /**
   * Turns one raw listing into the common shape.
   * Returns { skip: reason } for listings that are valid but out of scope (not AI/ML, already over …).
   * Throws if the listing doesn't have the shape the adapter expects.
   */
  normalize(raw: unknown, ctx?: { now?: Date }): NormalizedEvent | { skip: string };
}
