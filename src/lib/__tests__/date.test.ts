import { describe, expect, it } from "vitest";
import { addDaysISO, daysUntil, startOfMonthISO, toLocalISODate } from "../date";

describe("local date helpers", () => {
  it("formats local calendar date without UTC shift", () => {
    const localMidnight = new Date(2026, 11, 1, 0, 15, 0); // Dec 1, 2026 00:15 local
    expect(toLocalISODate(localMidnight)).toBe("2026-12-01");
    expect(startOfMonthISO(localMidnight)).toBe("2026-12-01");
  });

  it("adds days in local calendar", () => {
    const ref = new Date(2026, 0, 30); // Jan 30, 2026
    expect(addDaysISO(2, ref)).toBe("2026-02-01");
  });

  it("computes daysUntil relative to local midnight", () => {
    const ref = new Date(2026, 5, 10, 22, 30);
    expect(daysUntil("2026-06-10", ref)).toBe(0);
    expect(daysUntil("2026-06-17", ref)).toBe(7);
    expect(daysUntil("2026-06-07", ref)).toBe(-3);
  });
});
