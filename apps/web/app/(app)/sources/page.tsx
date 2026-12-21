import type { Metadata } from "next";
import { AlertTriangle, Ban, CheckCircle2, ExternalLink, KeyRound } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { listSources, type SourceRow } from "@/lib/sources/data";
import { PageHeader } from "@/components/app-shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { safeHref } from "@/components/events/event-card";

export const metadata: Metadata = { title: "Sources" };

const AGO = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(d: Date | null) {
  if (!d) return "never";
  const mins = Math.round((d.getTime() - Date.now()) / 60_000);
  if (mins > -60) return AGO.format(mins, "minute");
  if (mins > -60 * 48) return AGO.format(Math.round(mins / 60), "hour");
  return AGO.format(Math.round(mins / (60 * 24)), "day");
}

/** What the source is doing right now, in words — never a colour on its own. */
function health(s: SourceRow) {
  if (!s.enabled) return { tone: "closed" as const, text: "Not collected" };
  if (s.configProblem) return { tone: "pending" as const, text: "Needs setup" };
  if (s.consecutiveFailures > 0) return { tone: "closing" as const, text: `Failing (${s.consecutiveFailures}×)` };
  if (!s.lastSuccessAt) return { tone: "unknown" as const, text: "Not run yet" };
  return { tone: "open" as const, text: `Last run ${ago(s.lastSuccessAt)}` };
}

export default async function SourcesPage() {
  const user = await requireUser();
  const [prefs, sources] = await Promise.all([getPreferences(db, user.id), listSources(db)]);
  const collected = sources.filter((s) => s.enabled);
  const excluded = sources.filter((s) => !s.enabled);

  return (
    <>
      <PageHeader title="Sources" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <Card>
          <CardBody className="flex flex-col gap-2">
            <h2 className="text-title-md font-semibold">Where these opportunities come from</h2>
            <p className="text-body-md text-on-surface-variant">
              Every site below was checked against its robots.txt and its terms before a single request was made. A site is only read when both
              allow it; where they don&apos;t, it is listed here with the clause that rules it out, so nothing is quietly missing. Listings are
              never invented: if a source doesn&apos;t publish a prize, a fee or a deadline, that field stays empty.
            </p>
          </CardBody>
        </Card>

        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-title-md font-semibold">
            <CheckCircle2 aria-hidden className="size-5 text-success" />
            Collected ({collected.length})
          </h2>
          {collected.map((s) => {
            const h = health(s);
            return (
              <Card key={s.slug}>
                <CardBody className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <a
                        href={safeHref(s.baseUrl)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex w-fit items-center gap-1.5 text-title-sm font-semibold underline-offset-4 hover:underline"
                      >
                        {s.name}
                        <ExternalLink aria-hidden className="size-3.5" />
                      </a>
                      <p className="font-mono text-mono-sm text-on-surface-variant">
                        {s.eventCount} event{s.eventCount === 1 ? "" : "s"} held
                        {s.runEveryHours ? ` · checked every ${s.runEveryHours}h` : ""}
                        {s.lastItemCount !== null ? ` · ${s.lastItemCount} seen last run` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {s.verifiedSource === false ? <Badge tone="pending">Community-listed</Badge> : null}
                      <Badge tone={h.tone}>{h.text}</Badge>
                    </div>
                  </div>
                  {s.accessNotes ? <p className="text-body-sm text-on-surface-variant">{s.accessNotes}</p> : null}
                  {s.configProblem ? (
                    <p className="flex items-start gap-2 rounded-[8px] bg-warning-container px-3 py-2 text-body-sm text-on-warning-container">
                      <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {s.configProblem}
                    </p>
                  ) : null}
                  {s.lastError ? (
                    <p className="flex items-start gap-2 rounded-[8px] bg-surface-container-high px-3 py-2 font-mono text-mono-sm text-on-surface-variant">
                      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">Last error: {s.lastError}</span>
                    </p>
                  ) : null}
                </CardBody>
              </Card>
            );
          })}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-title-md font-semibold">
            <Ban aria-hidden className="size-5 text-on-surface-variant" />
            Assessed and left alone ({excluded.length})
          </h2>
          <p className="text-body-md text-on-surface-variant">
            These sites list opportunities we&apos;d like to show you. Their rules say no, or they offer no way in that respects them.
          </p>
          <Card>
            <CardBody className="flex flex-col divide-y-2 divide-outline-variant p-0">
              {excluded.map((s) => (
                <div key={s.slug} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={safeHref(s.baseUrl)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex items-center gap-1.5 text-title-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {s.name}
                      <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                    <Badge tone="closed">{s.accessStatus === "blocked" ? "Their rules say no" : s.accessStatus}</Badge>
                  </div>
                  {s.accessNotes ? <p className="text-body-sm text-on-surface-variant">{s.accessNotes}</p> : null}
                </div>
              ))}
            </CardBody>
          </Card>
        </section>
      </div>
    </>
  );
}
