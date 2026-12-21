import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences } from "@/lib/preferences/data";
import { getDashboardEvents } from "@/lib/events/queries";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { OpportunityMap } from "@/components/map/opportunity-map";
import { toMapEvents } from "@/lib/map/events";

export const metadata: Metadata = { title: "Map" };

export default async function MapPage() {
  const user = await requireUser();
  const prefs = await getPreferences(db, user.id);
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

  const events = toMapEvents(feed.mapMatches, now, tz);

  return (
    <>
      <PageHeader title="Map" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-gutter-lg px-gutter-lg py-gutter-lg">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-headline-sm font-semibold">In-person matches near you</h2>
            <p className="mt-1 max-w-2xl text-body-md text-on-surface-variant">
              {prefs.locations.length
                ? "Circles are your saved places and their radius. Pins are matching in-person and hybrid events inside them. Online events aren't on the map; they're always in your matches."
                : "Save a place to see in-person events around it. Until then, your matches are online events only."}
            </p>
          </div>
          <Link href="/settings#locations" className="text-label-lg font-semibold text-primary hover:underline">
            {prefs.locations.length ? "Edit places and radius" : "Add a location"}
          </Link>
        </div>

        <OpportunityMap places={prefs.locations.map((l) => ({ label: l.label, lat: l.lat, lon: l.lon, radiusKm: l.radiusKm }))} events={events} />

        <Card className="overflow-hidden">
          <CardHeader
            title={`${events.length} on the map`}
            description={
              feed.outOfReachCount
                ? `${feed.outOfReachCount} more in-person ${feed.outOfReachCount === 1 ? "match is" : "matches are"} outside your radius.`
                : "Every in-person match within reach is shown."
            }
          />
          {events.length ? (
            <ul className="divide-y divide-outline-variant">
              {events.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 px-gutter-lg py-gutter-md sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-title-sm font-semibold">{e.title}</p>
                    <p className="text-body-sm text-on-surface-variant">{e.where}</p>
                    <p className="font-mono text-mono-sm text-on-surface-variant">{e.deadline}</p>
                    {e.note ? <p className="text-body-sm text-warning">Approximate: {e.note}</p> : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge tone="match">{e.match}% match</Badge>
                    <Link href={e.href} className="text-label-md font-semibold text-primary hover:underline">
                      Details<span className="sr-only"> for {e.title}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <CardBody>
              <EmptyState
                title="Nothing to pin yet"
                body={
                  prefs.locations.length
                    ? "No matching in-person event falls within your radius right now. Try a wider radius, or check back after the next sync."
                    : "Add a location in Settings to see in-person events around you."
                }
              />
            </CardBody>
          )}
        </Card>
        <p className="text-body-sm text-on-surface-variant">
          Events are placed at their city's centre, from the listing's city name. Map ©{" "}
          <a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noopener noreferrer">
            OpenStreetMap
          </a>{" "}
          contributors. City data ©{" "}
          <a href="https://www.geonames.org/" className="underline" target="_blank" rel="noopener noreferrer">
            GeoNames
          </a>{" "}
          (CC BY 4.0).{" "}
          <a href="https://www.openstreetmap.org/fixthemap" className="underline" target="_blank" rel="noopener noreferrer">
            Report a map issue
          </a>
        </p>
      </div>
    </>
  );
}
