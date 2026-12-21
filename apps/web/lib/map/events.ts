// Turns event cards into what the map component draws (shared by the Map and Explore pages).
import type { EventCard } from "@/lib/events/queries";
import { countdown, formatDeadline, formatLabel } from "@/lib/events/format";
import { primaryLink } from "@/components/events/event-card";
import type { MapEvent } from "@/components/map/opportunity-map";

export function toMapEvents(cards: EventCard[], now: Date, timeZone: string): MapEvent[] {
  return cards
    .filter((e) => e.point)
    .map((e) => {
      const link = primaryLink(e);
      return {
        id: e.id,
        title: e.title,
        lat: e.point!.lat,
        lon: e.point!.lon,
        where: [formatLabel(e.format), e.city, e.distance && e.distance.km >= 5 ? `${Math.round(e.distance.km)} km from ${e.distance.from}` : null]
          .filter(Boolean)
          .join(" · "),
        deadline: e.nextDeadline
          ? `${e.nextDeadline.label}: ${formatDeadline(e.nextDeadline.dueAt, e.nextDeadline.timeKnown, timeZone)} (${countdown(e.nextDeadline.dueAt, now, timeZone).text})`
          : "Deadline not stated",
        match: e.match.score,
        href: `/events/${e.id}`,
        linkText: "Details",
        note: e.locationNote,
      };
    });
}
