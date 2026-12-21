import { MapPin } from "lucide-react";

/** Top bar of each signed-in page: title on the left; the user's radar (locations) and an optional action on the right. */
export function PageHeader({
  title,
  locations,
  action,
}: {
  title: string;
  locations?: { label: string; radiusKm: number }[];
  action?: React.ReactNode;
}) {
  return (
    <header className="border-b-2 border-on-surface bg-surface-container-lowest lg:sticky lg:top-0 lg:z-20">
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-gutter-lg py-3">
        <h1 className="text-headline-sm font-semibold sm:text-headline-md">{title}</h1>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
          {locations ? <RadarChip locations={locations} /> : null}
          {action}
        </div>
      </div>
    </header>
  );
}

/** "Tiruchirappalli (250 km) · Bengaluru (100 km) + Online", from the user's real saved locations. */
export function RadarChip({ locations }: { locations: { label: string; radiusKm: number }[] }) {
  const text = locations.length
    ? locations.map((l) => `${l.label} (${l.radiusKm} km)`).join(" · ") + " + Online"
    : "Online only · add a location in Settings";
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 overflow-hidden rounded-[8px] border-2 border-on-surface bg-secondary-container px-2.5 py-1 font-mono text-mono-sm text-on-secondary-container">
      <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{text}</span>
    </span>
  );
}
