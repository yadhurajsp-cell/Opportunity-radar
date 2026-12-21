// Turning a listing's "city, state, country" into a place from the world city list (GeoNames, via all-the-cities).
// Pure functions: the caller looks up candidates in the database and passes them in.

/** Lower-case, accents removed, punctuation collapsed: "Montréal" → "montreal", "St. John's" → "st john s". */
export function placeKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Old or alternative names → the name used in the city list. Mostly Indian cities that were renamed
 * or are commonly written two ways. Both directions are searched.
 */
const ALIASES: Record<string, string> = {
  bangalore: "bengaluru",
  "macau sar": "macau",
  "hong kong sar": "hong kong",
  bombay: "mumbai",
  madras: "chennai",
  calcutta: "kolkata",
  gurugram: "gurgaon",
  mysore: "mysuru",
  mangalore: "mangaluru",
  trivandrum: "thiruvananthapuram",
  cochin: "kochi",
  ernakulam: "cochin",
  pondicherry: "puducherry",
  vizag: "visakhapatnam",
  belgaum: "belagavi",
  benares: "varanasi",
  banaras: "varanasi",
  poona: "pune",
  baroda: "vadodara",
  allahabad: "prayagraj",
  panjim: "panaji",
  "delhi ncr": "delhi",
  "bengaluru urban": "bengaluru",
  "hubli dharwad": "hubli",
  "nyc": "new york city",
  "new york": "new york city",
  "sf": "san francisco",
  "washington dc": "washington d c",
};

/** Keys to look up for a name: the name itself plus any alias in either direction. */
export function placeKeys(name: string): string[] {
  const k = placeKey(name);
  const out = new Set([k]);
  if (ALIASES[k]) out.add(ALIASES[k]!);
  for (const [from, to] of Object.entries(ALIASES)) if (to === k) out.add(from);
  return [...out].filter(Boolean);
}

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US",
  us: "US",
  "united states of america": "US",
  america: "US",
  uk: "GB",
  england: "GB",
  scotland: "GB",
  "great britain": "GB",
  "south korea": "KR",
  korea: "KR",
  "republic of korea": "KR",
  "macau sar": "MO",
  macao: "MO",
  "hong kong sar": "HK",
  "czech republic": "CZ",
  turkey: "TR",
  turkiye: "TR",
  uae: "AE",
  russia: "RU",
  vietnam: "VN",
  "viet nam": "VN",
  taiwan: "TW",
  "the netherlands": "NL",
  holland: "NL",
};

let countryIndex: Map<string, string> | null = null;
function buildCountryIndex() {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const idx = new Map<string, string>();
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      let name: string | undefined;
      try {
        name = names.of(code);
      } catch {
        continue;
      }
      if (name && name !== code) idx.set(placeKey(name), code);
    }
  for (const [k, v] of Object.entries(COUNTRY_ALIASES)) idx.set(k, v);
  return idx;
}

/** "India" → "IN", "United States" → "US", "IN" → "IN". Unknown → null. */
export function countryCode(name: string | null | undefined): string | null {
  if (!name) return null;
  // "China / Online", "India (Hybrid)": keep the place part.
  const t = name.split(/[/(]/)[0]!.trim();
  countryIndex ??= buildCountryIndex();
  const named = countryIndex.get(placeKey(t));
  if (named) return named;
  return /^[A-Z]{2}$/.test(t) && t !== "UK" ? t : null;
}

/** Territories the city list files under their own code, though listings often say the parent country. */
const ALSO_UNDER: Record<string, string[]> = { CN: ["CN", "HK", "MO"] };

/** "IN" → "India" */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export interface PlaceCandidate {
  id: number;
  name: string;
  country: string;
  adminCode?: string | null;
  population: number;
  lat: number;
  lon: number;
}

export interface PlaceMatch {
  place: PlaceCandidate;
  /** Set when other places share the name, so the pick is a best guess. */
  note: string | null;
}

export interface LocationAttempt {
  /** The name as the listing wrote it. */
  name: string;
  keys: string[];
}

/**
 * What to look up for an event, in order: the city, then each part of the state field (listings sometimes put
 * a venue in "city" and the city in "state", e.g. "Riocentro" / "Rio de Janeiro").
 * `key` changes whenever any part of the location changes.
 */
export function locationQuery(e: { city: string | null; state: string | null; country: string | null }) {
  // Several cities ("Sydney, Australia; Atlanta, USA") can't be placed on one point.
  if (!e.city || /[;]/.test(e.city)) return null;
  const code = countryCode(e.country);
  const stateParts = (e.state ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const attempts: LocationAttempt[] = [e.city, ...stateParts]
    .filter((n) => placeKey(n).length >= 2)
    .map((name) => ({ name, keys: placeKeys(name) }));
  return {
    attempts,
    country: code,
    countries: code ? (ALSO_UNDER[code] ?? [code]) : null,
    // Short state codes ("WA", "SC") match the city list's admin codes for the US and some other countries.
    stateHints: stateParts.filter((x) => /^[A-Z]{2,3}$/.test(x)),
    key: [placeKey(e.city), placeKey(e.state ?? ""), code ?? placeKey(e.country ?? "")].join("|"),
  };
}

/**
 * Picks the place a listing means from the candidates with a matching name.
 * Without a country, only a clear winner is accepted (one place, or one far bigger than the rest).
 */
export function choosePlace(candidates: PlaceCandidate[], country: string | null, stateHints: string[] = []): PlaceMatch | null {
  const countries = country ? (ALSO_UNDER[country] ?? [country]) : null;
  let pool = countries ? candidates.filter((c) => countries.includes(c.country)) : candidates;
  const inState = pool.filter((c) => c.adminCode && stateHints.includes(c.adminCode));
  if (inState.length) pool = inState;
  // The listing names a state, and none of several same-named places is in it: don't guess.
  else if (stateHints.length && pool.length > 1 && pool.some((c) => c.adminCode && /^[A-Z]{2,3}$/.test(c.adminCode))) return null;
  if (!pool.length) return null;
  const sorted = [...pool].sort((a, b) => b.population - a.population);
  const best = sorted[0]!;
  // Others count as rivals only if they're at least a fifth of the size: a big city beats villages of the same name.
  const rivals = sorted.slice(1).filter((c) => c.population >= best.population / 5);
  if (!country && rivals.length) return null;
  if (!country && sorted.length > 1 && best.population < 100_000) return null;
  return {
    place: best,
    note: rivals.length ? `${rivals.length + 1} places called ${best.name} in ${countryName(best.country)}; chose the largest` : null,
  };
}

/** Great-circle distance in km (for display and tests; the database uses PostGIS). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}
