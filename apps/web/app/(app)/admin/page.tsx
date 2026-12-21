import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDot } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { loadOverview, loadRejectedEnrichments } from "@/lib/admin/data";
import { listSources } from "@/lib/sources/data";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/app-shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";

export const metadata: Metadata = { title: "Admin" };

function when(d: Date | null | undefined) {
  if (!d) return "never";
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60_000);
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 48) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / (60 * 24))} d ago`;
}

function Stat({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] border-2 border-outline-variant bg-surface-container-lowest px-4 py-3">
      <span className="font-mono text-mono-sm uppercase text-on-surface-variant">{label}</span>
      <span className="text-headline-sm font-semibold">{value}</span>
      {note ? <span className="text-body-sm text-on-surface-variant">{note}</span> : null}
    </div>
  );
}

export default async function AdminPage() {
  await requireAdmin();
  const [o, sources, rejected] = await Promise.all([loadOverview(), listSources(db), loadRejectedEnrichments(10)]);
  const pending = o.duplicates.pending ?? 0;
  const failing = sources.filter((s) => s.enabled && s.consecutiveFailures > 0);
  const enrichmentFailed = Object.entries(o.enrichment)
    .filter(([k]) => k !== "succeeded")
    .reduce((a, [, v]) => a + v, 0);

  return (
    <>
      <PageHeader title="Admin" />
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        {/* What needs a person, first. */}
        <section className="flex flex-col gap-3">
          <h2 className="text-title-md font-semibold">Needs attention</h2>
          <Card>
            <CardBody className="flex flex-col gap-3">
              {pending === 0 && failing.length === 0 && o.mail.failed === 0 ? (
                <p className="flex items-center gap-2 text-body-md">
                  <CheckCircle2 aria-hidden className="size-5 text-success" />
                  Nothing is waiting. Sources are running, no duplicates to review, no failed emails this week.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {pending > 0 ? (
                    <li className="flex flex-wrap items-center gap-2 text-body-md">
                      <CircleDot aria-hidden className="size-4 text-tertiary" />
                      {pending} possible {pending === 1 ? "duplicate" : "duplicates"} to review.
                      <Link href="/admin/duplicates" className="font-semibold underline underline-offset-4">
                        Review now
                      </Link>
                    </li>
                  ) : null}
                  {failing.map((s) => (
                    <li key={s.slug} className="flex flex-wrap items-center gap-2 text-body-md">
                      <AlertTriangle aria-hidden className="size-4 text-error" />
                      <strong>{s.name}</strong> has failed {s.consecutiveFailures}× in a row.
                      <span className="font-mono text-mono-sm text-on-surface-variant">{s.lastError}</span>
                    </li>
                  ))}
                  {o.mail.failed > 0 ? (
                    <li className="flex items-center gap-2 text-body-md">
                      <AlertTriangle aria-hidden className="size-4 text-error" />
                      {o.mail.failed} email {o.mail.failed === 1 ? "send" : "sends"} failed in the last 7 days.
                    </li>
                  ) : null}
                </ul>
              )}
            </CardBody>
          </Card>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md font-semibold">The catalogue</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Events listed" value={o.events.live} note={`${o.events.newToday} found today`} />
            <Stat label="Verified source" value={o.events.verified} note={`${o.events.live - o.events.verified} community-listed`} />
            <Stat label="On the map" value={o.events.withPoint} note={o.geocodingWaiting ? `${o.geocodingWaiting} waiting to be placed` : "all placed"} />
            <Stat label="Hidden as duplicates" value={o.events.merged} note="kept in full, never deleted" />
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md font-semibold">People and sending</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Accounts" value={o.users.total} note={`${o.users.newThisWeek} this week · ${o.users.admins} admin`} />
            <Stat label="Notifications (7 d)" value={o.notifications.total} note={`${o.notifications.unread} unread`} />
            <Stat label="Emails sent (7 d)" value={o.mail.sent} note={o.mail.failed ? `${o.mail.failed} failed` : "none failed"} />
            <Stat label="Last email" value={when(o.mail.lastAt)} />
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md font-semibold">What AI read</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Accepted" value={o.enrichment.succeeded ?? 0} note="every fact carries a quote" />
            <Stat label="Rejected or failed" value={enrichmentFailed} note="never shown as fact" />
          </div>
          {rejected.length ? (
            <Card>
              <CardBody className="flex flex-col divide-y-2 divide-outline-variant p-0">
                {rejected.map((r) => (
                  <div key={r.eventId} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/events/${r.eventId}`} className="text-title-sm font-semibold underline-offset-4 hover:underline">
                        {r.title}
                      </Link>
                      <Badge tone="closed">{r.status}</Badge>
                    </div>
                    <p className="font-mono text-mono-sm text-on-surface-variant">
                      {r.model} · {when(r.updatedAt)}
                    </p>
                    {r.error ? <p className="text-body-sm text-on-surface-variant">{r.error}</p> : null}
                  </div>
                ))}
              </CardBody>
            </Card>
          ) : null}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title-md font-semibold">Recent discovery runs</h2>
            <Link href="/sources" className="text-body-sm font-semibold underline underline-offset-4">
              All sources and their terms
            </Link>
          </div>
          <Card>
            <CardBody className="overflow-x-auto p-0">
              {o.runs.length === 0 ? (
                <p className="py-3 text-body-md text-on-surface-variant">No run yet. Start the worker with `pnpm worker`, or run `pnpm discover` once.</p>
              ) : (
                <table className="w-full min-w-[640px] border-collapse text-left">
                  <thead>
                    <tr className="border-b-2 border-on-surface font-mono text-mono-sm uppercase">
                      <th scope="col" className="py-2 pr-3 font-medium">Source</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Started</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Result</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Seen</th>
                      <th scope="col" className="py-2 pr-3 font-medium">New</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Updated</th>
                      <th scope="col" className="py-2 font-medium">Skipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.runs.map((r) => (
                      <tr key={r.id} className="border-b border-outline-variant last:border-0 align-top">
                        <td className="py-2 pr-3 text-body-sm font-semibold">{r.sourceName}</td>
                        <td className="py-2 pr-3 font-mono text-mono-sm text-on-surface-variant">{when(r.startedAt)}</td>
                        <td className="py-2 pr-3">
                          <Badge tone={r.status === "succeeded" ? "open" : r.status === "running" ? "pending" : "closing"}>{r.status}</Badge>
                          {r.errorMessage ? <p className="mt-1 max-w-[280px] text-body-sm text-error">{r.errorMessage}</p> : null}
                        </td>
                        <td className="py-2 pr-3 font-mono text-mono-sm">{r.fetched}</td>
                        <td className="py-2 pr-3 font-mono text-mono-sm">{r.created}</td>
                        <td className="py-2 pr-3 font-mono text-mono-sm">{r.updated}</td>
                        <td className="py-2 font-mono text-mono-sm">{r.skipped}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>
        </section>
      </div>
    </>
  );
}
