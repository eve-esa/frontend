import { describe, expect, it } from "vitest";
import {
  customRange,
  customRangeProblem,
  formatDuration,
  toCsv,
  usagePeriodLabel,
} from "./apiKeys";

describe("customRange", () => {
  it("runs from the first local midnight to the one after the last day", () => {
    const range = customRange("2026-12-01", "2026-12-31");
    expect(range).not.toBeNull();
    expect(new Date(range!.start).getTime()).toBe(new Date(2026, 11, 1).getTime());
    expect(new Date(range!.end).getTime()).toBe(new Date(2027, 0, 1).getTime());
  });

  it("takes one day, and refuses a wrong order, a bad date or more than 366 days", () => {
    expect(customRange("2026-12-05", "2026-12-05")).not.toBeNull();
    expect(customRange("2026-12-05", "2026-12-04")).toBeNull();
    expect(customRange("2026-02-30", "2026-03-01")).toBeNull();
    expect(customRange("2025-01-01", "2026-12-01")).toBeNull();
    expect(customRange(undefined, "2026-12-01")).toBeNull();
  });

  it("says what is wrong", () => {
    expect(customRangeProblem("2026-12-01")).toBe("Pick a start and an end date.");
    expect(customRangeProblem("2026-12-05", "2026-12-04")).toBe(
      "The end date is before the start date.",
    );
    expect(customRangeProblem("2025-01-01", "2026-12-01")).toBe(
      "Pick a range of at most 366 days.",
    );
    expect(customRangeProblem("2026-12-01", "2026-12-02")).toBeNull();
  });
});

describe("usage formatting", () => {
  it("shows short durations in ms and long ones in seconds", () => {
    expect(formatDuration(40)).toBe("40 ms");
    expect(formatDuration(1500)).toBe("1.5 s");
    expect(formatDuration(null)).toBe("–");
  });

  it("names a custom range by its first and last day", () => {
    const start = new Date(2026, 11, 1).toISOString();
    const end = new Date(2026, 11, 8).toISOString();
    expect(
      usagePeriodLabel({ period_start: start, period_end: null, range_end: end, keys: [] }),
    ).toBe("1 Dec 2026 to 7 Dec 2026");
  });

  it("writes CSV that spreadsheets read as text", () => {
    expect(toCsv([["a", 1], ['say "hi", now', "=SUM(A1)"]])).toBe(
      'a,1\r\n"say ""hi"", now",\'=SUM(A1)\r\n',
    );
  });
});
