import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { dayKey, monthGrid, monthParam, parseMonth, shiftMonth, trackedCalendar } from "@/lib/calendar";
import { countdown, formatDeadline } from "@/lib/events/format";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Deadlines" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const prefs = await getPreferences(db, user.id);
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const raw = (await searchParams).month;
  const { year, month } = parseMonth(typeof raw === "string" ? raw : undefined, now, tz);
  const items = await trackedCalendar(db, user.id, new Date(Date.UTC(year, month - 2, 20))); // from shortly before the month shown
  const byDay = new Map<string, typeof items>();
  for (const it of items) byDay.set(dayKey(it.dueAt, tz), [...(byDay.get(dayKey(it.dueAt, tz)) ?? []), it]);
  const today = dayKey(now, tz);
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
  const upcoming = items.filter((i) => i.dueAt > now).slice(0, 20);

  return (
    <>
      <PageHeader title="Deadlines" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-body-md text-on-surface-variant">
            Deadlines and start dates of events you're tracking (interested, saved, registered or participating), in your time zone ({tz}).
          </p>
          <a href="/calendar.ics" className="funky-btn inline-flex items-center gap-1.5 rounded-md bg-surface-container-lowest px-3 py-2 text-label-lg font-semibold" download>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Add to your calendar (.ics)
          </a>
        </div>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-on-surface px-gutter-lg py-3">
            <Link href={`/calendar?month=${monthParam(prev.year, prev.month)}`} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-label-lg font-semibold hover:bg-surface-container-low" aria-label="Previous month">
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Previous</span>
            </Link>
            <h2 className="text-headline-sm font-semibold">{monthName}</h2>
            <Link href={`/calendar?month=${monthParam(next.year, next.month)}`} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-label-lg font-semibold hover:bg-surface-container-low" aria-label="Next month">
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          {/* The grid is for seeing the month at a glance; the list below has the same dates for screen readers. */}
          <div className="hidden sm:block" aria-hidden="true">
            <div className="grid grid-cols-7 border-b border-outline-variant bg-surface-container-low">
              {WEEKDAYS.map((d) => (
                <div key={d} className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
                  {d}
                </div>
              ))}
            </div>
            {monthGrid(year, month).map((week, w) => (
              <div key={w} className="grid grid-cols-7 border-b border-outline-variant last:border-0">
                {week.map((day) => (
                  <div key={day.key} className={cn("min-h-[96px] border-r border-outline-variant p-1.5 last:border-r-0", !day.inMonth && "bg-surface-container-low/60 text-on-surface-variant/60")}>
                    <span className={cn("inline-flex size-6 items-center justify-center rounded-full font-mono text-[12px]", day.key === today && "border-2 border-on-surface bg-primary font-semibold text-on-primary")}>
                      {day.date}
                    </span>
                    <div className="mt-1 flex flex-col gap-1">
                      {(byDay.get(day.key) ?? []).slice(0, 3).map((it, i) => (
                        <Link
                          key={i}
                          href={`/events/${it.eventId}`}
                          tabIndex={-1}
                          title={`${it.label}: ${it.title}`}
                          className={cn(
                            "truncate rounded-[4px] border px-1 py-0.5 text-[11px] leading-tight",
                            it.kind === "starts" ? "border-secondary bg-secondary-container text-on-secondary-container" : "border-primary bg-primary/10 text-on-surface",
                          )}
                        >
                          {it.title}
                        </Link>
                      ))}
                      {(byDay.get(day.key)?.length ?? 0) > 3 ? <span className="text-[11px] text-on-surface-variant">+{byDay.get(day.key)!.length - 3} more</span> : null}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Coming up" description="Your next 20 tracked dates." />
          {upcoming.length ? (
            <ol className="divide-y divide-outline-variant">
              {upcoming.map((it, i) => {
                const c = countdown(it.dueAt, now, tz);
                return (
                  <li key={i} className="flex flex-col gap-1 px-gutter-lg py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <Link href={`/events/${it.eventId}`} className="text-title-sm font-semibold hover:text-primary hover:underline">
                        {it.title}
                      </Link>
                      <p className="text-body-sm text-on-surface-variant">{it.label}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm">{formatDeadline(it.dueAt, it.timeKnown, tz)}</span>
                      {it.kind === "deadline" ? <Badge tone={c.urgent ? "pending" : "neutral"}>{c.text}</Badge> : <Badge tone="category">Starts</Badge>}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <CardBody>
              <EmptyState title="Nothing coming up" body="Save opportunities (Home, Explore) and their deadlines show up here and in your calendar file." />
            </CardBody>
          )}
        </Card>
      </div>
    </>
  );
}
