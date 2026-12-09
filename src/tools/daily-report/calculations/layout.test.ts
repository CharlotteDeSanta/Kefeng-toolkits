import { describe, expect, it } from "vitest";
import { WorkCalendarRegistry } from "../../monthly-report/calculations/work-calendar";
import type { DailyRecord } from "../types";
import { buildDailyLines, dailyReportFileName } from "./layout";

function record(date: string, done: string): DailyRecord {
  return {
    date,
    doneToday: done,
    planTomorrow: `${done}计划`,
    techLeader: "曹铮",
    implementer: "曹铮",
  };
}

describe("daily report layout", () => {
  it("builds two rows per day with the expected merges", () => {
    const calendar = new WorkCalendarRegistry();
    const lines = buildDailyLines(
      [record("2026-09-04", "完成 A"), record("2026-09-05", "周末加班")],
      calendar,
    );

    expect(lines.map((line) => line.role)).toEqual([
      "Title",
      "DetailHeader",
      "DailyDone",
      "DailyPlan",
      "DailyDone",
      "DailyPlan",
    ]);
    expect(lines[0]).toMatchObject({
      role: "Title",
      columnCount: 5,
    });
    expect(lines[0].cells[0]).toBe("实施记录日报");
    expect(lines[1].cells).toEqual([
      "日期",
      "完成/计划",
      "每日完成内容",
      "项目技术负责人",
      "项目实施人员",
    ]);

    expect(lines[2]).toMatchObject({
      role: "DailyDone",
      mergeDownCols: [1, 4, 5],
      mergeDownCount: 2,
      restDay: false,
    });
    expect(lines[2].cells).toEqual([
      "2026-09-04",
      "今日完成",
      "完成 A",
      "曹铮",
      "曹铮",
    ]);
    expect(lines[3].cells).toEqual([
      "",
      "明日计划",
      "完成 A计划",
      "",
      "",
    ]);

    expect(lines[4].restDay).toBe(true);
  });

  it("uses the expected file name", () => {
    expect(dailyReportFileName({ year: 2026, month: 9 })).toBe(
      "实施记录日报_2026-09.xlsx",
    );
  });
});
