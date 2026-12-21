// Runs one source adapter end to end and records the run and the source's health.
// One bad listing never stops a run: it is counted as failed and the run continues.
import { eq, sql } from "drizzle-orm";
import type { Database } from "@radar/db";
import { schema as s } from "@radar/db";
import type { SourceAdapter } from "@radar/adapters";
import { Ingestor } from "./ingest";

export interface RunResult {
  runId: number;
  status: "succeeded" | "partial" | "failed";
  fetched: number;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  failed: number;
  errorMessage: string | null;
}

export class SourceNotRunnableError extends Error {}

export async function runSource(
  db: Database,
  adapter: SourceAdapter,
  opts: {
    maxPages?: number;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    log?: (m: string) => void;
    now?: () => Date;
    env?: Record<string, string | undefined>;
  } = {},
): Promise<RunResult> {
  const log = opts.log ?? (() => {});
  const [source] = await db.select().from(s.source).where(eq(s.source.slug, adapter.slug));
  if (!source) throw new SourceNotRunnableError(`Source ${adapter.slug} is not registered. Run pnpm db:seed.`);
  if (!source.enabled) {
    throw new SourceNotRunnableError(`Source ${adapter.slug} is disabled (${source.accessStatus}): ${source.accessNotes ?? ""}`);
  }

  const problem = adapter.configProblem?.(opts.env ?? process.env);
  if (problem) throw new SourceNotRunnableError(problem);

  const [run] = await db.insert(s.discoveryRun).values({ sourceId: source.id }).returning({ id: s.discoveryRun.id });
  const counts = { fetched: 0, created: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 };
  const ingestor = new Ingestor(db, source.id, run!.id, opts.now, adapter.verifiedSource);
  const http = adapter.createHttp({ fetchImpl: opts.fetchImpl, sleep: opts.sleep, env: opts.env });
  const itemErrors: string[] = [];
  let fatal: string | null = null;

  try {
    for await (const listing of adapter.fetchListings(http, { maxPages: opts.maxPages, log })) {
      counts.fetched++;
      try {
        await ingestor.storeRaw(listing.externalId, listing.raw);
        const n = adapter.normalize(listing.raw, { now: opts.now?.() ?? new Date() });
        if ("skip" in n) {
          counts.skipped++;
          continue;
        }
        const { outcome } = await ingestor.ingest(n);
        counts[outcome]++;
      } catch (e) {
        counts.failed++;
        if (itemErrors.length < 5) itemErrors.push(`${listing.externalId}: ${(e as Error).message.slice(0, 200)}`);
      }
    }
  } catch (e) {
    const status = (e as { status?: number }).status;
    fatal =
      status === 401 || status === 403
        ? `${adapter.name} refused the request (HTTP ${status}). Check the API token in .env.`
        : (e as Error).message;
  }

  const status: RunResult["status"] = fatal ? (counts.fetched ? "partial" : "failed") : counts.failed ? "partial" : "succeeded";
  const errorMessage = fatal ?? (itemErrors.length ? `Some listings failed: ${itemErrors.join(" | ")}` : null);
  const finishedAt = opts.now?.() ?? new Date();

  await db
    .update(s.discoveryRun)
    .set({ ...counts, status, errorMessage, finishedAt })
    .where(eq(s.discoveryRun.id, run!.id));

  await db
    .update(s.source)
    .set(
      status === "failed"
        ? { lastRunAt: finishedAt, lastError: errorMessage, consecutiveFailures: sql`${s.source.consecutiveFailures} + 1` }
        : {
            lastRunAt: finishedAt,
            lastSuccessAt: finishedAt,
            lastError: errorMessage,
            consecutiveFailures: 0,
            lastItemCount: counts.fetched,
          },
    )
    .where(eq(s.source.id, source.id));

  log(
    `${adapter.slug}: ${status}. fetched ${counts.fetched}, new ${counts.created}, updated ${counts.updated}, unchanged ${counts.unchanged}, skipped ${counts.skipped}, failed ${counts.failed}${errorMessage ? `. ${errorMessage}` : ""}`,
  );
  return { runId: run!.id, status, ...counts, errorMessage };
}
