import { describe, expect, it } from "vitest";
import { choosePlace, countryCode, distanceKm, locationQuery, placeKey, placeKeys, type PlaceCandidate } from "../src";

const p = (id: number, name: string, country: string, population: number, adminCode: string | null = null): PlaceCandidate => ({
  id,
  name,
  country,
  adminCode,
  population,
  lat: 0,
  lon: 0,
});

describe("place names", () => {
  it("ignores accents, case and punctuation", () => {
    expect(placeKey("Montréal")).toBe("montreal");
    expect(placeKey("  St. John's ")).toBe("st john s");
  });

  it("knows renamed Indian cities in both directions", () => {
    expect(placeKeys("Bangalore")).toEqual(["bangalore", "bengaluru"]);
    expect(placeKeys("Bengaluru")).toEqual(["bengaluru", "bangalore", "bengaluru urban"]);
    expect(placeKeys("Gurugram")).toContain("gurgaon");
    expect(placeKeys("Ernakulam")).toContain("cochin");
  });

  it("reads country names, common short forms and odd suffixes", () => {
    expect(countryCode("India")).toBe("IN");
    expect(countryCode("United States")).toBe("US");
    expect(countryCode("USA")).toBe("US");
    expect(countryCode("UK")).toBe("GB"); // not the code "UK", which doesn't exist
    expect(countryCode("China / Online")).toBe("CN");
    expect(countryCode("Atlantis")).toBeNull();
  });
});

describe("choosing the place a listing means", () => {
  it("uses the country, and picks the big city over villages of the same name", () => {
    const m = choosePlace([p(1, "Macau", "BR", 18070), p(2, "Macau", "MO", 520400), p(3, "Macau", "FR", 3212)], "CN");
    expect(m?.place.id).toBe(2); // China includes Macau and Hong Kong
    expect(m?.note).toBeNull();
    expect(choosePlace([p(1, "Pune", "IN", 2935744), p(2, "Pune", "IN", 4000)], "IN")?.note).toBeNull();
  });

  it("uses a US state code, and refuses to guess when no candidate is in that state", () => {
    const columbias = [p(1, "Columbia", "US", 129272, "SC"), p(2, "Columbia", "US", 121717, "MO")];
    expect(choosePlace(columbias, "US", ["MO"])?.place.id).toBe(2);
    expect(choosePlace(columbias, "US")?.note).toBe("2 places called Columbia in United States; chose the largest");
    const buenaVistas = [p(1, "Buena Vista", "US", 7800, "MI"), p(2, "Buena Vista", "US", 6000, "VA")];
    expect(choosePlace(buenaVistas, "US", ["FL"])).toBeNull();
  });

  it("without a country, accepts only a clear winner", () => {
    expect(choosePlace([p(1, "Kyoto", "JP", 1459640)], null)?.place.id).toBe(1);
    expect(choosePlace([p(1, "Washington", "GB", 53526), p(2, "Washington", "US", 24299)], null)).toBeNull();
  });

  it("tries the state field when the city field holds a venue", () => {
    const q = locationQuery({ city: "Riocentro", state: "Rio de Janeiro", country: "Brazil" })!;
    expect(q.attempts.map((a) => a.name)).toEqual(["Riocentro", "Rio de Janeiro"]);
    expect(q.country).toBe("BR");
    expect(locationQuery({ city: "Columbia", state: "SC", country: "USA" })!.stateHints).toEqual(["SC"]);
    expect(locationQuery({ city: "Sydney, Australia; Atlanta, USA", state: null, country: null })).toBeNull();
  });

  it("changes its key when any part of the location changes", () => {
    const a = locationQuery({ city: "Pune", state: "Maharashtra", country: "India" })!.key;
    const b = locationQuery({ city: "Pune", state: null, country: "India" })!.key;
    expect(a).not.toBe(b);
  });

  it("measures distance on the globe", () => {
    expect(Math.round(distanceKm({ lat: 18.52, lon: 73.86 }, { lat: 19.08, lon: 72.88 }))).toBe(120); // Pune–Mumbai
  });
});
