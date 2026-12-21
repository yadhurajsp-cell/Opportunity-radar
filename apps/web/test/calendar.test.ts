import { describe, expect, it } from "vitest";
import { dayKey, monthGrid, parseMonth, shiftMonth, toIcs } from "@/lib/calendar";

describe("calendar", () => {
  it("lays out a month Monday-first", () => {
    const g = monthGrid(2027, 1); // Jan 2027 starts on a Friday
    expect(g[0]!.map((d) => d.key)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(g[0]![4]!.inMonth).toBe(true);
    expect(g.at(-1)!.at(-1)!.key).toBe("2027-01-31");
  });

  it("reads and moves months, falling back to the current month", () => {
    expect(parseMonth("2027-02", new Date(), "UTC")).toEqual({ year: 2027, month: 2 });
    expect(parseMonth("2027-13", new Date("2026-12-31T20:00:00Z"), "Asia/Kolkata")).toEqual({ year: 2027, month: 1 }); // already Jan 1 in India
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(dayKey(new Date("2027-01-05T18:29:00Z"), "Asia/Kolkata")).toBe("2027-01-05");
  });

  it("writes a valid .ics: timed deadlines in UTC with a reminder, date-only ones as all-day, text escaped, lines folded", () => {
    const ics = toIcs(
      [
        { eventId: 7, title: "ACL 2027", label: "Paper deadline (ARR; round 1)", dueAt: new Date("2027-01-05T18:29:59Z"), timeKnown: true, kind: "deadline" },
        { eventId: 8, title: "A very long conference name, with commas, that goes on and on past seventy-five characters", label: "Event starts", dueAt: new Date("2027-06-22T12:00:00Z"), timeKnown: false, kind: "starts" },
      ],
      { appUrl: "http://localhost:3000/", timeZone: "Asia/Kolkata", now: new Date("2026-12-16T00:00:00Z") },
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20270105T182959Z");
    expect(ics).toContain("SUMMARY:Paper deadline (ARR\; round 1): ACL 2027");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270622");
    expect(ics).toContain("URL:http://localhost:3000/events/7");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });
});
