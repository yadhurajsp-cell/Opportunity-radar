import { countDistinct, sql } from "drizzle-orm";
import type { db as Database } from "@/lib/db";
import { eventSourceRef, source } from "@radar/db/schema";
import { ADAPTERS } from "@radar/adapters";

export type SourceRow = {
  slug: string;
  name: string;
  baseUrl: string;
  accessStatus: string;
  accessNotes: string | null;
  enabled: boolean;
  lastRunAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  consecutiveFailures: number;
  lastItemCount: number | null;
  /** Events we currently hold from this source. */
  eventCount: number;
  /** Set when an adapter exists but cannot run until the user configures something. */
  configProblem: string | null;
  runEveryHours: number | null;
  /** False when this source's own listings are community-submitted rather than checked. */
  verifiedSource: boolean | null;
};

/** Every source we have assessed — the ones we read, and the ones we decided not to, with the reason. */
export async function listSources(db: typeof Database): Promise<SourceRow[]> {
  const [rows, counts] = await Promise.all([
    db.select().from(source).orderBy(sql`case when ${source.enabled} then 0 else 1 end`, source.name),
    db
      .select({ sourceId: eventSourceRef.sourceId, n: countDistinct(eventSourceRef.eventId) })
      .from(eventSourceRef)
      .groupBy(eventSourceRef.sourceId),
  ]);
  const byId = new Map(counts.map((c) => [c.sourceId, Number(c.n)]));

  return rows.map((r) => {
    const adapter = ADAPTERS[r.slug];
    return {
      slug: r.slug,
      name: r.name,
      baseUrl: r.baseUrl,
      accessStatus: r.accessStatus,
      accessNotes: r.accessNotes,
      enabled: r.enabled,
      lastRunAt: r.lastRunAt,
      lastSuccessAt: r.lastSuccessAt,
      lastError: r.lastError,
      consecutiveFailures: r.consecutiveFailures,
      lastItemCount: r.lastItemCount,
      eventCount: byId.get(r.id) ?? 0,
      configProblem: adapter?.configProblem?.(process.env) ?? null,
      runEveryHours: adapter?.runEveryHours ?? null,
      verifiedSource: adapter ? adapter.verifiedSource : null,
    };
  });
}
