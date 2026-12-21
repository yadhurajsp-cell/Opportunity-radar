import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { listDuplicatePairs } from "@radar/catalog";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, EmptyState } from "@/components/ui/card";
import { DuplicateReview, UndoMerge } from "@/components/admin/duplicate-review";

export const metadata: Metadata = { title: "Duplicate review" };

const TABS = [
  { key: "pending", label: "To review" },
  { key: "merged", label: "Merged" },
  { key: "rejected", label: "Not duplicates" },
  { key: "superseded", label: "No longer asked" },
] as const;

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const raw = params.status;
  const status = TABS.some((t) => t.key === raw) ? (raw as string) : "pending";
  const pairs = await listDuplicatePairs(db, { status });
  const moved = Number(params.moved ?? 0);
  const done =
    params.done === "merged"
      ? `Merged. Nothing was deleted${moved > 0 ? `, and ${moved} saved ${moved === 1 ? "entry" : "entries"} moved across` : ""}. You can undo it under “Merged”.`
      : params.done === "rejected"
        ? "Marked as different opportunities. Both stay listed."
        : params.done === "undone"
          ? "The listing is back. Saves that moved stayed where they moved to."
          : null;

  return (
    <>
      <PageHeader title="Duplicate review" />
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <p className="text-body-md text-on-surface-variant">
          Listings the discovery run thinks may be the same opportunity. Nothing is merged automatically — every pair
          here is waiting for a person to decide, and every decision is recorded with who made it.
        </p>

        {done ? (
          <p role="status" className="funky-card bg-secondary-container px-4 py-3 text-body-md text-on-secondary-container">
            {done}
          </p>
        ) : null}

        <nav aria-label="Filter by decision" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/admin/duplicates?status=${t.key}`}
              aria-current={status === t.key ? "page" : undefined}
              className={
                status === t.key
                  ? "funky-btn rounded-full bg-primary px-3 py-1 text-label-md font-semibold text-on-primary"
                  : "funky-btn rounded-full bg-surface-container-lowest px-3 py-1 text-label-md font-semibold"
              }
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {pairs.length === 0 ? (
          <Card>
            <CardBody>
              <EmptyState
                title={status === "pending" ? "Nothing to review" : "Nothing here"}
                body={
                  status === "pending"
                    ? "Every pair the discovery run flagged has been decided. New ones appear here after the next run."
                    : "No pair has that decision yet."
                }
              />
            </CardBody>
          </Card>
        ) : status === "pending" ? (
          pairs.map((pair) => <DuplicateReview key={pair.id} pair={pair} />)
        ) : (
          <Card>
            <CardBody className="flex flex-col divide-y-2 divide-outline-variant p-0">
              {pairs.map((pair) => {
                const kept = pair.events.find((e) => e.id === pair.keptEventId);
                const hidden = pair.events.find((e) => e.id !== pair.keptEventId);
                return (
                  <section
                    key={pair.id}
                    aria-label={`Decision on ${pair.events[0].title} and ${pair.events[1].title}`}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <Link href={`/events/${pair.events[0].id}`} className="text-title-sm font-semibold underline-offset-4 hover:underline">
                        {pair.events[0].title}
                      </Link>
                      <span className="text-body-sm text-on-surface-variant">and</span>
                      <Link href={`/events/${pair.events[1].id}`} className="text-title-sm font-semibold underline-offset-4 hover:underline">
                        {pair.events[1].title}
                      </Link>
                    </div>
                    <p className="font-mono text-mono-sm text-on-surface-variant">
                      {Math.round(pair.score * 100)}% alike · {pair.reason}
                      {pair.reviewedAt ? ` · decided ${new Date(pair.reviewedAt).toISOString().slice(0, 10)}` : ""}
                      {pair.reviewedBy ? ` by ${pair.reviewedBy}` : ""}
                    </p>
                    {status === "merged" && kept && hidden ? (
                      <>
                        <p className="text-body-sm">
                          Kept <strong>{kept.title}</strong>; <strong>{hidden.title}</strong> is hidden and its page points here.
                        </p>
                        <UndoMerge pairId={pair.id} />
                      </>
                    ) : null}
                  </section>
                );
              })}
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
