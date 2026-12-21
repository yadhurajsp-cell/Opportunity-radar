"use client";
// Interactive map in the Signal Grid style: your saved places with their radius, and in-person matches within reach.
// Tiles: OpenStreetMap's standard tiles by default (interactive viewing only, attribution always shown), warmed with a
// CSS filter to sit on the cream palette. Set NEXT_PUBLIC_MAP_TILE_URL / NEXT_PUBLIC_MAP_ATTRIBUTION to switch provider.
import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import "leaflet/dist/leaflet.css";

export interface MapPlace {
  label: string;
  lat: number;
  lon: number;
  radiusKm: number;
}
export interface MapEvent {
  id: number;
  title: string;
  lat: number;
  lon: number;
  where: string;
  deadline: string;
  match: number;
  href: string;
  linkText: string;
  note: string | null;
}

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · ' +
    'Cities <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a>';

/** Small DOM helper: text always goes in as textContent, because titles and labels come from outside sources. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Events at the same spot (same city) share one pin. */
function groupByPlace(events: MapEvent[]) {
  const groups = new Map<string, MapEvent[]>();
  for (const e of events) {
    const k = `${e.lat.toFixed(4)},${e.lon.toFixed(4)}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.values()].map((g) => g.sort((a, b) => b.match - a.match));
}

function pinElement(group: MapEvent[]) {
  const pin = el("div", "radar-pin");
  const head = el("div", "radar-pin-head");
  head.append(el("span", "radar-pin-dot"));
  pin.append(head);
  if (group.length > 1) pin.append(el("span", "radar-pin-count", String(group.length)));
  return pin;
}

function placeChip(p: MapPlace) {
  const chip = el("div", "radar-place-chip");
  chip.append(el("span", "radar-place-dot"), el("span", "", `${p.label} · ${p.radiusKm} km`));
  return chip;
}

function popupElement(group: MapEvent[]) {
  const root = el("div", "radar-popup-body");
  if (group.length > 1) root.append(el("p", "radar-popup-kicker", `${group.length} events here`));
  for (const e of group) {
    const item = el("article", "radar-popup-item");
    const top = el("div", "radar-popup-top");
    top.append(el("h3", "radar-popup-title", e.title), el("span", "radar-popup-match", `${e.match}%`));
    item.append(top, el("p", "radar-popup-meta", e.where), el("p", "radar-popup-deadline", e.deadline));
    if (e.note) item.append(el("p", "radar-popup-note", `Approximate: ${e.note}`));
    // Links inside the app open in place; outside links open in a new tab.
    const external = /^https?:/.test(e.href);
    const a = el("a", "radar-popup-link", external ? `${e.linkText} ↗` : `${e.linkText} →`);
    a.href = e.href;
    if (external) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    item.append(a);
    root.append(item);
  }
  return root;
}

export function OpportunityMap({ places, events, compact = false }: { places: MapPlace[]; events: MapEvent[]; compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const fitAll = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !box.current) return;
      // A view must be set before shapes are added. Scroll-zoom only after the person clicks the map,
      // so scrolling the page doesn't get stuck on it.
      map = L.map(box.current, { scrollWheelZoom: false, zoomControl: false, worldCopyJump: true, attributionControl: false }).setView([21, 78], 4);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.control.attribution({ position: "bottomleft", prefix: false }).addAttribution(ATTRIBUTION).addTo(map);
      map.on("click focus", () => map?.scrollWheelZoom.enable());
      map.on("mouseout blur", () => map?.scrollWheelZoom.disable());
      L.tileLayer(TILE_URL, { maxZoom: 18, className: "radar-tiles" }).addTo(map);

      const bounds = L.latLngBounds([]);
      for (const p of places) {
        const circle = L.circle([p.lat, p.lon], {
          radius: p.radiusKm * 1000,
          color: "#261814",
          weight: 2,
          dashArray: "6 6",
          fillColor: "#b3f5eb",
          fillOpacity: 0.35,
          interactive: false,
        }).addTo(map);
        const marker = (lat: number, html: HTMLElement) =>
          L.marker([lat, p.lon], {
            icon: L.divIcon({ className: "radar-place", html, iconSize: [0, 0], iconAnchor: [0, 0] }),
            keyboard: false,
            interactive: false,
            zIndexOffset: -100,
          }).addTo(map!);
        marker(p.lat, el("div", "radar-place-centre"));
        // Label on the circle's southern edge, clear of pins at the city centre.
        marker(circle.getBounds().getSouth(), placeChip(p));
        bounds.extend(circle.getBounds());
      }

      for (const group of groupByPlace(events)) {
        const first = group[0]!;
        const label = group.length > 1 ? `${group.length} events: ${group.map((e) => e.title).join(", ")}` : `${first.title}, ${first.match}% match`;
        L.marker([first.lat, first.lon], {
          icon: L.divIcon({ className: "radar-pin-wrap", html: pinElement(group), iconSize: [34, 44], iconAnchor: [17, 42], popupAnchor: [0, -40] }),
          title: label,
          alt: label,
          riseOnHover: true,
        })
          .addTo(map)
          .bindPopup(() => popupElement(group), { className: "radar-popup", maxWidth: 320, minWidth: 240, closeButton: true });
        bounds.extend([first.lat, first.lon]);
      }

      fitAll.current = () => {
        if (bounds.isValid()) map?.fitBounds(bounds, { padding: [36, 36], maxZoom: 9 });
        else map?.setView([21, 78], 4); // India
      };
      fitAll.current();
      setReady(true);
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [places, events]);

  return (
    <div className="funky-card relative overflow-hidden rounded-md">
      <div
        ref={box}
        role="region"
        aria-label="Map of your saved places and nearby in-person matches. The same events are listed below the map."
        className={compact ? "radar-map h-[260px] w-full" : "radar-map h-[460px] w-full sm:h-[540px]"}
      />
      {/* Legend and "show all" sit above the map, in the page's own style. */}
      <div className="pointer-events-none absolute right-3 top-3 z-[500] flex flex-col items-end gap-2">
        <div className="pointer-events-auto hidden rounded-md data-[compact=true]:!hidden border-2 border-on-surface bg-surface-container-lowest/95 px-3 py-2 shadow-[3px_3px_0_0_var(--color-on-surface)] sm:block" data-compact={compact}>
          <p className="mb-1 font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">Legend</p>
          <ul className="flex flex-col gap-1.5 text-body-sm">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-4 rounded-full border-2 border-dashed border-on-surface bg-secondary-container" />
              Your place + radius
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-flex size-4 items-center justify-center rounded-full border-2 border-on-surface bg-primary">
                <span className="size-1.5 rounded-full bg-white" />
              </span>
              In-person match
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-on-surface bg-secondary-container px-0.5 font-mono text-[9px] font-bold">
                3
              </span>
              Several in one city
            </li>
          </ul>
        </div>
        {ready && (places.length || events.length) ? (
          <button
            type="button"
            onClick={() => fitAll.current()}
            className="funky-btn pointer-events-auto inline-flex items-center gap-1.5 rounded-md bg-surface-container-lowest px-3 py-1.5 text-label-md font-semibold"
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
            Show all
          </button>
        ) : null}
      </div>
      <p data-compact={compact} className="flex flex-wrap gap-x-4 gap-y-1 data-[compact=true]:!hidden border-t-2 border-on-surface bg-surface-container-lowest px-3 py-2 text-body-sm sm:hidden">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-dashed border-on-surface bg-secondary-container" />
          Your place + radius
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-on-surface bg-primary" />
          In-person match
        </span>
      </p>
    </div>
  );
}
