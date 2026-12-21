// Download your tracked deadlines as an .ics file (Google Calendar, Outlook, Apple Calendar). Signed-in only.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { toIcs, trackedCalendar } from "@/lib/calendar";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const now = new Date();
  const prefs = await getPreferences(db, session.user.id);
  const items = await trackedCalendar(db, session.user.id, new Date(now.getTime() - 7 * 86_400_000));
  const body = toIcs(items, { appUrl: new URL(req.url).origin, timeZone: prefs.profile?.timezone ?? "Asia/Kolkata", now });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="ai-opportunity-radar-deadlines.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
