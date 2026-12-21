import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, CalendarClock, CheckCheck, RefreshCw, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { listNotifications } from "@radar/catalog";
import { formatDeadline } from "@/lib/events/format";
import { markReadAction } from "@/app/actions/notifications";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifications" };

const TYPES = {
  new_match: { label: "New matches", icon: Sparkles },
  deadline: { label: "Deadlines", icon: CalendarClock },
  change: { label: "Updates", icon: RefreshCw },
} as const;
type Type = keyof typeof TYPES;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const raw = (await searchParams).type;
  const type = (typeof raw === "string" && raw in TYPES ? raw : undefined) as Type | undefined;
  const [prefs, notes] = await Promise.all([getPreferences(db, user.id), listNotifications(db, user.id, { type, limit: 100 })]);
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <>
      <PageHeader title="Notifications" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Filter by type" className="flex flex-wrap gap-2">
            {([undefined, ...Object.keys(TYPES)] as (Type | undefined)[]).map((t) => (
              <Link
                key={t ?? "all"}
                href={t ? `/notifications?type=${t}` : "/notifications"}
                aria-current={type === t ? "page" : undefined}
                className={cn(
                  "rounded-full border-2 px-3 py-1 text-label-md font-semibold",
                  type === t ? "border-on-surface bg-secondary-container text-on-secondary-container" : "border-outline-variant hover:border-on-surface",
                )}
              >
                {t ? TYPES[t].label : "All"}
              </Link>
            ))}
          </nav>
          {unread ? (
            <form action={markReadAction}>
              <button type="submit" className="funky-btn inline-flex items-center gap-1.5 rounded-md bg-surface-container-lowest px-3 py-1.5 text-label-lg font-semibold">
                <CheckCheck className="size-4" aria-hidden="true" />
                Mark all read
              </button>
            </form>
          ) : null}
        </div>

        {!prefs.notifications.inApp ? (
          <p className="rounded-md border-2 border-dashed border-outline-variant px-4 py-3 text-body-md text-on-surface-variant">
            In-app alerts are off, so the sidebar won't show a count.{" "}
            <Link href="/settings#notifications" className="font-semibold text-primary hover:underline">
              Turn them on
            </Link>
          </p>
        ) : null}

        {notes.length ? (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-outline-variant">
              {notes.map((n) => {
                const Icon = TYPES[n.type].icon;
                return (
                  <li key={n.id} className={cn("flex items-start gap-3 px-gutter-lg py-gutter-md", !n.readAt && "bg-secondary-container/30")}>
                    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-on-surface", n.type === "deadline" ? "bg-warning-container" : n.type === "change" ? "bg-tertiary-container" : "bg-secondary-container")}>
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-body-md", !n.readAt && "font-semibold")}>
                        {n.eventId ? (
                          <Link href={`/events/${n.eventId}`} className="hover:text-primary hover:underline">
                            {n.title}
                          </Link>
                        ) : (
                          n.title
                        )}
                        {!n.readAt ? <span className="sr-only"> (unread)</span> : null}
                      </p>
                      {n.body ? <p className="text-body-sm text-on-surface-variant">{n.body}</p> : null}
                      <p className="mt-0.5 font-mono text-mono-sm text-on-surface-variant">{formatDeadline(n.createdAt, true, tz)}</p>
                    </div>
                    {!n.readAt ? (
                      <form action={markReadAction}>
                        <input type="hidden" name="id" value={n.id} />
                        <button type="submit" className="rounded-md border border-outline-variant px-2 py-1 text-label-md hover:border-on-surface" aria-label={`Mark "${n.title}" read`}>
                          Mark read
                        </button>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : (
          <Card>
            <CardBody>
              <EmptyState
                title={type ? `No ${TYPES[type].label.toLowerCase()} yet` : "No notifications yet"}
                body="You'll hear about strong new matches, deadlines of events you track (3 days ahead by default) and changes to them."
              />
              <p className="mt-3 flex items-center justify-center gap-1.5 text-body-sm text-on-surface-variant">
                <BellRing className="size-4" aria-hidden="true" />
                Daily email digest:{" "}
                {prefs.notifications.emailDigest ? `on, at ${String(prefs.notifications.digestHour).padStart(2, "0")}:00 your time` : "off"} ·{" "}
                <Link href="/settings#notifications" className="font-semibold text-primary hover:underline">
                  Change
                </Link>
              </p>
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
