import { describe, expect, it } from "vitest";
import {
  isoWeekOf,
  lastIsoWeekOfYear,
  mondayOfIsoWeek,
  weekDates,
  weekRangeText,
  weekdayText,
} from "./week";

describe("ISO week helpers", () => {
  it("maps 2026-W01 to the previous December", () => {
    expect(mondayOfIsoWeek(2026, 1)).toBe("2025-12-29");
  });

  it("detects the ISO year across a calendar boundary", () => {
    expect(isoWeekOf(new Date(2026, 0, 1))).toEqual({ year: 2026, week: 1 });
    expect(isoWeekOf(new Date(2027, 0, 1))).toEqual({ year: 2026, week: 53 });
  });

  it("supports 53-week years", () => {
    expect(lastIsoWeekOfYear(2026)).toBe(53);
    expect(lastIsoWeekOfYear(2027)).toBe(52);
  });

  it("builds seven dates and a readable range", () => {
    expect(weekDates(2026, 1)).toEqual([
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-04",
    ]);
    expect(weekRangeText(2026, 1)).toBe("2026-W01（12-29 ~ 01-04）");
  });

  it("names weekdays from Monday", () => {
    expect(weekdayText(0)).toBe("周一");
    expect(weekdayText(6)).toBe("周日");
  });
});
