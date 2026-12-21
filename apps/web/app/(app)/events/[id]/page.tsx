import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, Info, MapPin, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { getEventDetail } from "@/lib/events/detail";
import { resolveMergedEvent } from "@radar/catalog";
import { countdown, formatDeadline, formatLabel, formatMoney } from "@/lib/events/format";
import { toMapEvents } from "@/lib/map/events";
import { FIELD_NAMES, fieldName, showValue } from "@/lib/events/change-text";
import { PageHeader } from "@/components/app-shell/page-header";
import { Badge, Sticker } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { primaryLink, safeHref } from "@/components/events/event-card";
import { OpportunityMap } from "@/components/map/opportunity-map";
import { TrackControl } from "@/components/tracking/track-control";
import { NoteForm } from "@/components/tracking/note-form";

export const metadata: Metadata = { title: "Opportunity" };

function evidenceValue(field: string, v: unknown) {
  if (field === "is_free") return v ? "Free" : "Paid";
  if (field === "format") return formatLabel(String(v));
  return showValue(v, "UTC");
}

function dateRange(start: Date | null, end: Date | null, tz: string) {
  if (!start && !end) return "Dates not stated";
  const f = (d: Date) => formatDeadline(d, false, tz);
  if (start && end && f(start) !== f(end)) return `${f(start)} – ${f(end)}`;
  return f((start ?? end)!);
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md border-2 border-on-surface bg-surface-container-lowest p-3 shadow-[3px_3px_0_0_var(--color-on-surface)]">
      <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">{label}</p>
      <p className="mt-1 text-title-md font-semibold">{value}</p>
      {note ? <p className="mt-0.5 text-body-sm text-on-surface-variant">{note}</p> : null}
    </div>
  );
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const prefs = await getPreferences(db, user.id);
  const now = new Date();
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const requestedId = Number((await params).id);
  if (!Number.isInteger(requestedId) || requestedId < 1) notFound();
  // This listing may have been folded into another as a duplicate: send the reader to the one that was kept.
  const id = await resolveMergedEvent(db, requestedId);
  if (id !== requestedId) redirect(`/events/${id}`);
  const d = await getEventDetail(
    db,
    id,
    { topicIds: prefs.topicIds, categoryIds: prefs.categoryIds, formats: prefs.formats, educationLevel: prefs.profile?.educationLevel ?? null, locations: prefs.locations, userId: user.id },
    now,
  );
  if (!d) notFound();
  const e = d.card;
  const link = primaryLink(e);
  const regHref = d.registrationUrl ? safeHref(d.registrationUrl) : "#";
  const money = formatMoney(e.prizePoolAmount, e.prizePoolCurrency);
  const fee = e.isFree === true ? "Free" : e.isFree === false ? (formatMoney(d.registrationFeeAmount, "INR") ?? "Paid") : "Not stated";
  const team = e.teamMin && e.teamMax ? (e.teamMin === e.teamMax ? `${e.teamMin}` : `${e.teamMin}–${e.teamMax}`) : e.teamMax ? `Up to ${e.teamMax}` : e.teamMin ? `${e.teamMin}+` : "Not stated";
  const next = e.nextDeadline;
  const where = [d.venue, e.city, d.state, d.country].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader title="Opportunity" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <Link href="/explore" className="inline-flex w-fit items-center gap-1.5 text-label-lg font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Explore
        </Link>

        {d.closedBecause ? (
          <div role="status" className="flex items-center gap-2 rounded-md border-2 border-on-surface bg-warning-container px-4 py-3 text-body-md text-on-warning-container">
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            {d.closedBecause} It's kept here for reference.
          </div>
        ) : null}

        {/* Hero */}
        <section className="funky-card flex flex-col gap-gutter-md rounded-md bg-surface-container-lowest p-gutter-lg">
          <div className="flex flex-col gap-gutter-md lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {e.categoryName ? <Badge tone="category">{e.categoryName}</Badge> : null}
                <Badge tone="neutral">
                  {formatLabel(e.format)}
                  {e.format !== "online" && e.city ? ` · ${e.city}` : ""}
                </Badge>
                {e.verified ? <Badge tone="verified">Verified · {e.sourceName}</Badge> : <Badge tone="category">Listed on {e.sourceName}</Badge>}
                <Sticker tone={e.match.score >= 75 ? "mint" : "amber"} tilt="right">
                  {e.match.score}% match
                </Sticker>
              </div>
              <h2 className="text-headline-md font-bold sm:text-headline-lg">{e.title}</h2>
              <p className="mt-2 text-body-lg text-on-surface-variant">
                {e.organizer ? (
                  <>
                    By{" "}
                    {d.organizerUrl && safeHref(d.organizerUrl) !== "#" ? (
                      <a href={safeHref(d.organizerUrl)} target="_blank" rel="noopener noreferrer" className="font-semibold text-on-surface underline">
                        {e.organizer}
                      </a>
                    ) : (
                      <strong className="text-on-surface">{e.organizer}</strong>
                    )}
                  </>
                ) : (
                  "Organiser not stated"
                )}
                {d.distances.length ? ` · ${d.distances.map((x) => (x.km < 5 ? `in ${x.from}` : `${Math.round(x.km)} km from ${x.from}`)).join(" · ")}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
              <a
                href={regHref !== "#" ? regHref : link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="funky-btn inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-label-lg font-semibold text-on-primary"
              >
                {regHref !== "#" ? "Register on the official page" : link.text}
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              {regHref !== "#" && link.href !== regHref ? (
                <a href={link.href} target="_blank" rel="noopener noreferrer" className="funky-btn inline-flex items-center justify-center gap-2 rounded-md bg-surface px-4 py-2.5 text-label-lg font-semibold">
                  {link.text}
                  <ExternalLink className="size-4" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
              <div className="flex justify-center">
                <TrackControl eventId={e.id} status={e.tracking?.status ?? null} title={e.title} />
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Fact
              label={next ? next.label : "Next deadline"}
              value={next ? formatDeadline(next.dueAt, next.timeKnown, tz) : "Not stated"}
              note={next ? countdown(next.dueAt, now, tz).text + (next.timeKnown ? "" : " · time not stated") : undefined}
            />
            <Fact label="Event dates" value={dateRange(e.startsAt, e.endsAt, tz)} />
            {e.categorySlug === "conferences" ? (
              <Fact label="Team size" value={team} />
            ) : (
              <Fact label="Prize" value={money ?? "Not stated"} note={e.aiFilled.includes("prize") ? "Read by AI from the description" : undefined} />
            )}
            <Fact label="Entry fee" value={fee} note={e.aiFilled.includes("fee") ? "Read by AI from the description" : undefined} />
          </div>
        </section>

        <div className="grid gap-gutter-lg lg:grid-cols-[1fr_360px]">
          <div className="flex min-w-0 flex-col gap-gutter-lg">
            {e.tracking ? (
              <Card id="note">
                <CardBody>
                  <NoteForm eventId={e.id} note={e.tracking.note} />
                </CardBody>
              </Card>
            ) : (
              <p className="rounded-md border-2 border-dashed border-outline-variant px-4 py-3 text-body-md text-on-surface-variant">
                Press <strong className="text-on-surface">Save</strong> above to track this and add a private note.
              </p>
            )}

            {/* Why it matches */}
            <Card>
              <CardHeader title="How it fits you" description={`Match ${e.match.score}/100 for your profile. Separate from how complete the listing is.`} />
              <CardBody className="flex flex-col gap-2">
                {e.match.reasons.map((r) => (
                  <p key={r} className="flex items-start gap-2 text-body-md">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
                    {r}
                  </p>
                ))}
                {e.match.cautions.map((c) => (
                  <p key={c} className="flex items-start gap-2 text-body-md text-warning">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {c}
                  </p>
                ))}
                {!e.match.reasons.length && !e.match.cautions.length ? <p className="text-body-md text-on-surface-variant">Add topics and event types in Settings for a sharper match.</p> : null}
              </CardBody>
            </Card>

            {/* About */}
            <Card>
              <CardHeader title="About" />
              <CardBody className="flex flex-col gap-3">
                {e.summary ? (
                  <p className="rounded-md bg-secondary-container/50 p-3 text-body-md">
                    <span className="mr-1 inline-flex items-center gap-1 font-mono text-mono-sm uppercase text-on-secondary-container">
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      AI summary ·
                    </span>
                    {e.summary}
                  </p>
                ) : null}
                {d.description ? (
                  <div className="max-h-[480px] overflow-auto whitespace-pre-line text-body-md leading-relaxed">{d.description}</div>
                ) : (
                  <p className="text-body-md text-on-surface-variant">The source gave no description.</p>
                )}
                {e.topics.length ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {e.topics.map((t) => (
                      <Badge key={t} tone="neutral">
                        {t}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <p className="text-body-sm text-on-surface-variant">Description as published by {e.sourceName}.</p>
              </CardBody>
            </Card>

            {/* Eligibility */}
            <Card>
              <CardHeader title="Who can take part" />
              <CardBody className="flex flex-col gap-2">
                {e.eligibility.length ? (
                  <ul className="flex flex-col gap-1.5">
                    {e.eligibility.map((x) => (
                      <li key={x} className="flex items-start gap-2 text-body-md">
                        <Info className="mt-0.5 size-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                        {x}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-body-md text-on-surface-variant">Eligibility isn't stated. Check the official page.</p>
                )}
                <p className="text-body-md">Team size: {team}</p>
                {e.aiFilled.some((x) => x === "eligibility" || x === "team size") ? <p className="text-body-sm text-on-surface-variant">Some of this was read by AI from the description; see “Where this comes from”.</p> : null}
              </CardBody>
            </Card>

            {/* Deadlines */}
            <Card>
              <CardHeader title="Deadlines" description={`Shown in your time zone (${tz}).`} />
              {d.deadlines.length ? (
                <ol className="divide-y divide-outline-variant">
                  {d.deadlines.map((x, i) => (
                    <li key={i} className="flex flex-col gap-1 px-gutter-lg py-3 sm:flex-row sm:items-center sm:justify-between">
                      <span className={x.passed ? "text-body-md text-on-surface-variant line-through" : "text-body-md font-semibold"}>
                        {x.label ?? `${x.type.replace(/_/g, " ")} deadline`}
                      </span>
                      <span className="font-mono text-mono-sm">
                        {formatDeadline(x.dueAt, x.timeKnown, tz)}
                        {x.timeKnown ? "" : " (time not stated)"} · {x.passed ? "passed" : countdown(x.dueAt, now, tz).text}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <CardBody>
                  <p className="text-body-md text-on-surface-variant">No deadlines stated. Check the official page.</p>
                </CardBody>
              )}
            </Card>

            {/* Changes */}
            {d.changes.length ? (
              <Card>
                <CardHeader title="What changed" description="Updates we noticed on the source since this was first found." />
                <ul className="divide-y divide-outline-variant">
                  {d.changes.map((c, i) => (
                    <li key={i} className="px-gutter-lg py-3 text-body-md">
                      <span className="font-semibold">{fieldName(c.field)}</span>: {showValue(c.oldValue, tz)} → {showValue(c.newValue, tz)}
                      <span className="block font-mono text-mono-sm text-on-surface-variant">
                        {formatDeadline(c.detectedAt, true, tz)}
                        {c.sourceName ? ` · ${c.sourceName}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>

          <aside className="flex flex-col gap-gutter-lg">
            {/* Place */}
            <Card>
              <CardHeader title="Place" />
              <CardBody className="flex flex-col gap-3">
                <p className="flex items-start gap-2 text-body-md">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {e.format === "online" ? "Online. Join from anywhere." : where || "Place not stated"}
                </p>
                {d.distances.map((x) => (
                  <p key={x.from} className="text-body-sm">
                    {x.km < 5 ? `In ${x.from}` : `${Math.round(x.km)} km from ${x.from}`}{" "}
                    <span className={x.km <= x.radiusKm ? "text-secondary" : "text-warning"}>({x.km <= x.radiusKm ? "inside" : "outside"} your {x.radiusKm} km)</span>
                  </p>
                ))}
                {e.locationNote ? <p className="text-body-sm text-tertiary">Approximate: {e.locationNote}</p> : null}
                {e.point ? (
                  <OpportunityMap compact places={prefs.locations.map((l) => ({ label: l.label, lat: l.lat, lon: l.lon, radiusKm: l.radiusKm }))} events={toMapEvents([e], now, tz)} />
                ) : null}
              </CardBody>
            </Card>

            {/* Provenance */}
            <Card>
              <CardHeader title="Where this comes from" />
              <CardBody className="flex flex-col gap-3 text-body-sm">
                {d.sources.map((x) => (
                  <div key={x.url} className="rounded-md border border-outline-variant p-3">
                    <div className="flex items-center justify-between gap-2">
                      <a href={safeHref(x.url)} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                        {x.name}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                      {x.verifiedSource ? <Badge tone="verified">Organiser's platform</Badge> : <Badge tone="category">Community list</Badge>}
                    </div>
                    <p className="mt-1 text-on-surface-variant">
                      First found {formatDeadline(x.firstSeenAt, false, tz)} · last checked {formatDeadline(x.lastSeenAt, true, tz)}
                    </p>
                  </div>
                ))}
                {d.ai ? (
                  <div className="rounded-md border border-outline-variant p-3">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Sparkles className="size-4 text-primary" aria-hidden="true" />
                      Read by AI ({d.ai.model})
                    </p>
                    {d.ai.evidence.length ? (
                      <ul className="mt-2 flex flex-col gap-2">
                        {d.ai.evidence.map((x, i) => (
                          <li key={i}>
                            <span className="font-semibold">{FIELD_NAMES[x.field] ?? x.field}:</span> {evidenceValue(x.field, x.value)}
                            <q className="mt-0.5 block italic text-on-surface-variant">{x.quote}</q>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-on-surface-variant">Wrote the summary and topics; filled in no facts.</p>
                    )}
                    {d.ai.dropped ? (
                      <p className="mt-2 text-on-surface-variant">
                        {d.ai.dropped} other {d.ai.dropped === 1 ? "claim was" : "claims were"} dropped because the listing didn't back {d.ai.dropped === 1 ? "it" : "them"} up.
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className="rounded-md border border-outline-variant p-3">
                  <p className="font-semibold">
                    Listing quality: {e.quality.score}/100 ({e.quality.label})
                  </p>
                  {e.quality.gaps.length ? <p className="mt-1 text-on-surface-variant">Missing: {e.quality.gaps.join(", ")}.</p> : <p className="mt-1 text-on-surface-variant">Nothing important missing.</p>}
                </div>
              </CardBody>
            </Card>
          </aside>
        </div>
      </div>
    </>
  );
}
