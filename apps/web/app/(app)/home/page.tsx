import type { Metadata } from "next";
import Link from "next/link";
import { Bookmark, CalendarClock, CheckCircle2, Radar, Settings2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences, getTaxonomy } from "@/lib/preferences/data";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, CardHeader, EmptyState, Panel } from "@/components/ui/card";
import { Badge, Sticker } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Marquee } from "@/components/ui/marquee";
import { cn } from "@/lib/utils";
import { getDashboardEvents } from "@/lib/events/queries";
import { EventCard, EventRow } from "@/components/events/event-card";
import { getTrackerSummary } from "@/lib/tracking/dashboard";
import { STATUS_LABELS, type TrackStatus } from "@/lib/tracking/statuses";
import { countdown, formatDeadline } from "@/lib/events/format";
import { fieldName, showValue } from "@/lib/events/change-text";

export const metadata: Metadata = { title: "Home" };

// Every number on this page is real, never sample data.
const pad = (n: number) => String(n).padStart(2, "0");

export default async function HomePage() {
  const user = await requireUser();
  const firstName = user.name.split(" ")[0];
  const [prefs, taxonomy] = await Promise.all([getPreferences(db, user.id), getTaxonomy(db)]);
  const now = new Date();
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const feed = await getDashboardEvents(
    db,
    {
      topicIds: prefs.topicIds,
      categoryIds: prefs.categoryIds,
      formats: prefs.formats,
      educationLevel: prefs.profile?.educationLevel ?? null,
      locations: prefs.locations, userId: user.id,
    },
    now,
  );
  const tracker = await getTrackerSummary(
    db,
    {
      topicIds: prefs.topicIds,
      categoryIds: prefs.categoryIds,
      formats: prefs.formats,
      educationLevel: prefs.profile?.educationLevel ?? null,
      locations: prefs.locations,
      userId: user.id,
    },
    now,
  );
  const STATS = [
    { label: "Closing in 72h", value: feed.closingCount, icon: CalendarClock, tone: "bg-warning-container text-on-warning-container", note: "Matching deadlines in the next 3 days" },
    { label: "Matches", value: feed.matchCount, icon: Radar, tone: "bg-secondary-container text-on-secondary-container", note: "Open, by your interests, within reach" },
    { label: "Tracking", value: tracker.counts.active, icon: Bookmark, tone: "bg-surface-container-lowest text-on-surface", note: "Interested, saved, registered or participating" },
    { label: "Registered", value: tracker.counts.registered + tracker.counts.participating, icon: CheckCircle2, tone: "bg-success-container text-on-success-container", note: "Registered or taking part" },
  ];
  const onboarded = Boolean(prefs.profile?.onboardingCompletedAt);
  const topicNames = taxonomy.topics.filter((t) => prefs.topicIds.includes(t.id)).map((t) => t.name);
  const categoryNames = taxonomy.categories.filter((c) => prefs.categoryIds.includes(c.id)).map((c) => c.name);

  const ticker = [
    `Topics: ${topicNames.length ? topicNames.join(", ") : "all"}`,
    prefs.locations.length
      ? `In person: ${prefs.locations.map((l) => `${l.label} ${l.radiusKm} km`).join(", ")}`
      : "In person: no location saved yet",
    "Online: everywhere",
    `Kinds: ${categoryNames.length ? categoryNames.join(", ") : "all"}`,
  ];

  return (
    <>
      <PageHeader
        title="Home"
        locations={prefs.locations}
        action={
          <Button asChild size="sm" className="h-9">
            <Link href="/settings">
              <Settings2 aria-hidden="true" />
              Tune radar
            </Link>
          </Button>
        }
      />
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <Marquee items={ticker} className="rounded-[8px] border-2" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-headline-lg-mobile font-semibold sm:text-headline-lg">Welcome back, {firstName}</h2>
            <p className="mt-1 max-w-2xl text-body-md text-on-surface-variant">
              {topicNames.length
                ? `Showing matches for ${topicNames.slice(0, 3).join(", ")}${topicNames.length > 3 ? " and more" : ""}`
                : "Showing matches for all AI/ML topics"}
              {prefs.locations.length
                ? ` within your radius of ${prefs.locations.map((l) => l.label).join(" & ")}, plus online events.`
                : ", online only until you add a location."}
            </p>
          </div>
          <Sticker tone="amber" tilt="right">
            {feed.lastSyncedAt
              ? `Synced ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz }).format(feed.lastSyncedAt)}`
              : "Not synced yet"}
          </Sticker>
        </div>

        {!onboarded ? (
          <div className="funky-card flex flex-col gap-3 rounded-md bg-primary p-gutter-lg text-on-primary sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-title-lg font-semibold">Finish setting up your radar</p>
              <p className="text-body-md text-on-primary-container">Pick your topics, event types and locations so matches fit you.</p>
            </div>
            <Button asChild variant="secondary">
              <Link href="/onboarding">Continue setup</Link>
            </Button>
          </div>
        ) : null}

        <div className="grid gap-gutter-lg sm:grid-cols-2 xl:grid-cols-4">
          {STATS.map(({ label, value, icon: Icon, tone, note }) => (
            <div key={label} className={cn("funky-card rounded-md p-gutter-md", tone)}>
              <div className="flex items-center justify-between">
                <span className="text-label-lg font-medium">{label}</span>
                <Icon className="size-5 opacity-80" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-[32px] font-semibold leading-none">{pad(value)}</p>
              <p className="mt-2 text-body-sm opacity-80">{note}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-gutter-lg lg:grid-cols-[1fr_360px]">
          <div className="flex flex-col gap-gutter-lg">
            <section aria-labelledby="rec">
              <div className="mb-3 flex items-end justify-between gap-3">
                <h2 id="rec" className="text-headline-sm font-semibold">
                  Matching your topics
                </h2>
                <span className="text-body-sm text-on-surface-variant">Best match first · scores explained on each card</span>
              </div>
              {feed.outOfReachCount ? (
                <p className="mb-3 text-body-sm text-on-surface-variant">
                  {feed.outOfReachCount} more in-person {feed.outOfReachCount === 1 ? "event matches" : "events match"} your interests but{" "}
                  {prefs.locations.length ? "fall outside your radius" : "you haven't saved a location yet"}.{" "}
                  <Link href="/settings#locations" className="font-semibold text-primary hover:underline">
                    {prefs.locations.length ? "Widen a radius" : "Add a location"}
                  </Link>{" "}
                  ·{" "}
                  <Link href="/map" className="font-semibold text-primary hover:underline">
                    See the map
                  </Link>
                </p>
              ) : null}
              {feed.matches.length ? (
                <div className="grid gap-gutter-md md:grid-cols-2">
                  {feed.matches.map((e) => (
                    <EventCard key={e.id} e={e} timeZone={tz} now={now} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title={feed.lastSyncedAt ? "Nothing matches yet" : "No opportunities discovered yet"}
                  body={
                    feed.lastSyncedAt
                      ? "No open opportunity matches your topics and event types right now. Widen them in Settings, or check back after the next sync."
                      : "Run discovery (pnpm discover) or start the worker (pnpm worker) to fetch listings."
                  }
                />
              )}
            </section>
            <Card className="overflow-hidden">
              <CardHeader title="Recently discovered" description="All open AI/ML opportunities, newest first" />
              {feed.recent.length ? (
                <div className="divide-y divide-outline-variant">
                  {feed.recent.map((e) => (
                    <EventRow key={e.id} e={e} timeZone={tz} now={now} />
                  ))}
                </div>
              ) : (
                <CardBody>
                  <EmptyState title="Nothing discovered yet" body="Listings appear here after the first discovery run." />
                </CardBody>
              )}
            </Card>
          </div>
          <aside className="flex flex-col gap-gutter-lg">
            <Panel className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <h2 className="text-headline-sm font-semibold">Your radar</h2>
                <Link href="/settings" className="text-label-md font-semibold text-primary hover:underline">
                  Edit
                </Link>
              </div>
              <dl className="mt-4 flex flex-col gap-4 text-body-md">
                <div>
                  <dt className="font-mono text-mono-sm uppercase text-on-surface-variant">Topics</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {topicNames.length ? topicNames.map((n) => <Badge key={n} tone="category">{n}</Badge>) : <span className="text-on-surface-variant">All topics</span>}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-mono-sm uppercase text-on-surface-variant">Locations</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {prefs.locations.length ? (
                      prefs.locations.map((l) => (
                        <Badge key={l.id}>
                          {l.label} · {l.radiusKm} km
                        </Badge>
                      ))
                    ) : (
                      <span className="text-on-surface-variant">None yet, so only online events will match.</span>
                    )}
                  </dd>
                </div>
              </dl>
            </Panel>
            <Panel className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <h2 className="text-headline-sm font-semibold">Upcoming deadlines</h2>
                <Link href="/saved" className="text-label-md font-semibold text-primary hover:underline">
                  All tracked
                </Link>
              </div>
              {tracker.upcoming.length ? (
                <ol className="mt-3 flex flex-col gap-3">
                  {tracker.upcoming.map((e) => {
                    const c = countdown(e.nextDeadline!.dueAt, now, tz);
                    return (
                      <li key={e.id} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link href={`/events/${e.id}`} className="block truncate text-title-sm font-semibold hover:text-primary hover:underline">
                            {e.title}
                          </Link>
                          <p className="text-body-sm text-on-surface-variant">
                            {e.nextDeadline!.label} · {formatDeadline(e.nextDeadline!.dueAt, e.nextDeadline!.timeKnown, tz)}
                          </p>
                        </div>
                        <Badge tone={c.urgent ? "pending" : "neutral"} className="shrink-0">
                          {c.text}
                        </Badge>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="mt-3 text-body-md text-on-surface-variant">
                  {tracker.counts.active ? "No upcoming deadlines on what you're tracking." : "Save an opportunity and its deadlines show up here."}
                </p>
              )}
            </Panel>
            <Panel className="p-gutter-lg">
              <h2 className="text-headline-sm font-semibold">Updates on tracked events</h2>
              {tracker.changes.length ? (
                <ul className="mt-3 flex flex-col gap-3 text-body-sm">
                  {tracker.changes.map((c, i) => (
                    <li key={i}>
                      <Link href={`/events/${c.eventId}`} className="font-semibold hover:text-primary hover:underline">
                        {c.title}
                      </Link>
                      <span className="block text-on-surface-variant">
                        {fieldName(c.field)}: {showValue(c.oldValue, tz)} → {showValue(c.newValue, tz)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-body-md text-on-surface-variant">Deadline extensions and venue or prize changes to events you track show here.</p>
              )}
            </Panel>
            {tracker.activity.length ? (
              <Panel className="p-gutter-lg">
                <h2 className="text-headline-sm font-semibold">Your recent activity</h2>
                <ul className="mt-3 flex flex-col gap-2 text-body-sm">
                  {tracker.activity.map((a, i) => (
                    <li key={i}>
                      <span className="text-on-surface-variant">
                        {a.toStatus === null ? "Stopped tracking" : a.fromStatus === null ? `Saved as ${STATUS_LABELS[a.toStatus as TrackStatus]}` : `Marked ${STATUS_LABELS[a.toStatus as TrackStatus]}`}
                        {" · "}
                      </span>
                      <Link href={`/events/${a.eventId}`} className="font-semibold hover:text-primary hover:underline">
                        {a.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
          </aside>
        </div>
      </div>
    </>
  );
}
