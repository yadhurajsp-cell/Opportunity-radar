"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Trash2 } from "lucide-react";
import { addLocationAction, deleteLocationAction, updateRadiusAction } from "@/app/actions/preferences";
import { DEFAULT_RADIUS_KM, MAX_LOCATIONS, RADIUS_MAX, RADIUS_MIN } from "@/lib/preferences/schema";
import { Button } from "@/components/ui/button";
import { Alert, Field, Input } from "@/components/ui/form";
import { FormResult, SubmitButton } from "./form-bits";
import { CitySearch } from "./city-search";

type Loc = { id: number; label: string; radiusKm: number; source: string };

export function LocationsManager({ locations }: { locations: Loc[] }) {
  const full = locations.length >= MAX_LOCATIONS;
  return (
    <div className="flex flex-col gap-6">
      {locations.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">
          No locations yet. In-person events are matched within each location's radius. Online events are always included.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" aria-label="Your locations">
          {locations.map((l) => (
            <LocationRow key={l.id} loc={l} />
          ))}
        </ul>
      )}
      {full ? (
        <p className="text-body-md text-on-surface-variant">You've saved the maximum of {MAX_LOCATIONS} locations.</p>
      ) : (
        <AddLocation />
      )}
    </div>
  );
}

function LocationRow({ loc }: { loc: Loc }) {
  const [radiusState, radiusAction] = useActionState(updateRadiusAction, null);
  const [deleteState, deleteAction] = useActionState(deleteLocationAction, null);
  return (
    <li className="flex flex-col gap-3 rounded-md border border-outline-variant bg-surface-container-low p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-title-sm font-semibold">{loc.label}</p>
            <p className="font-mono text-mono-sm text-on-surface-variant">
              {loc.source === "browser" ? "From your browser" : "City centre"} · {loc.radiusKm} km
            </p>
          </div>
        </div>
        <form action={deleteAction}>
          <input type="hidden" name="locationId" value={loc.id} />
          <button
            type="submit"
            className="flex size-8 items-center justify-center rounded-[8px] text-on-surface-variant hover:bg-error-container hover:text-error"
            aria-label={`Remove ${loc.label}`}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </form>
      </div>
      <form action={radiusAction} className="flex items-center gap-2">
        <input type="hidden" name="locationId" value={loc.id} />
        <label htmlFor={`radius-${loc.id}`} className="text-label-md text-on-surface-variant">
          Radius
        </label>
        <Input
          id={`radius-${loc.id}`}
          name="radiusKm"
          type="number"
          min={RADIUS_MIN}
          max={RADIUS_MAX}
          defaultValue={loc.radiusKm}
          className="h-8 w-24 px-2 font-mono"
          aria-label={`Radius for ${loc.label} in km`}
        />
        <span className="text-label-md text-on-surface-variant">km</span>
        <SubmitButton pendingText="…" variant="outline">
          Update
        </SubmitButton>
      </form>
      {radiusState?.error || deleteState?.error ? (
        <div className="w-full">
          <FormResult state={radiusState?.error ? radiusState : deleteState} />
        </div>
      ) : radiusState?.ok ? (
        <span className="text-body-sm font-semibold text-success" role="status">
          Saved
        </span>
      ) : null}
    </li>
  );
}

function AddLocation() {
  const [state, formAction] = useActionState(addLocationAction, null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const browserForm = useRef<HTMLFormElement>(null);
  const cityForm = useRef<HTMLFormElement>(null);

  // Clear the city form after a successful add.
  useEffect(() => {
    if (state?.ok) cityForm.current?.reset();
  }, [state]);

  function useMyLocation() {
    setGeoError(null);
    if (!("geolocation" in navigator)) {
      setGeoError("Your browser can't share its location. Choose a city instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const f = browserForm.current!;
        (f.elements.namedItem("lat") as HTMLInputElement).value = String(pos.coords.latitude);
        (f.elements.namedItem("lon") as HTMLInputElement).value = String(pos.coords.longitude);
        f.requestSubmit();
      },
      () => {
        setLocating(false);
        setGeoError("Location access was blocked or unavailable. Choose a city instead.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-md border-2 border-dashed border-outline-variant p-4">
      <h3 className="text-title-sm font-semibold">Add a location</h3>
      <FormResult state={state} />
      {geoError ? <Alert>{geoError}</Alert> : null}
      <form ref={cityForm} action={formAction} className="grid gap-4 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
        <input type="hidden" name="source" value="place" />
        <Field id="city" label="City">
          <CitySearch id="city" name="placeId" resetKey={state} />
        </Field>
        <Field id="new-radius" label="Radius (km)">
          <Input id="new-radius" name="radiusKm" type="number" min={RADIUS_MIN} max={RADIUS_MAX} defaultValue={DEFAULT_RADIUS_KM} required />
        </Field>
        <SubmitButton pendingText="Adding…" variant="solid">
          Add city
        </SubmitButton>
      </form>
      <form ref={browserForm} action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="source" value="browser" />
        <input type="hidden" name="lat" />
        <input type="hidden" name="lon" />
        <input type="hidden" name="radiusKm" value={DEFAULT_RADIUS_KM} />
        <Button type="button" variant="outline" onClick={useMyLocation} disabled={locating}>
          <LocateFixed aria-hidden="true" />
          {locating ? "Finding you…" : "Use my current location"}
        </Button>
        <span className="text-body-sm text-on-surface-variant">Saved to about 1 km, with a {DEFAULT_RADIUS_KM} km radius you can change.</span>
      </form>
      <p className="text-body-sm text-on-surface-variant">
        Any town of 1,000+ people worldwide. City data ©{" "}
        <a href="https://www.geonames.org/" className="underline" target="_blank" rel="noopener noreferrer">
          GeoNames
        </a>{" "}
        (CC BY 4.0).
      </p>
    </div>
  );
}
