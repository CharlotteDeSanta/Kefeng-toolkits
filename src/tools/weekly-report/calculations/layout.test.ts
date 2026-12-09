import { describe, expect, it } from "vitest";
import type { WeekDayRecord } from "../types";
import { weekDates } from "./week";
import { buildWeeklyLines, weeklyReportFileName } from "./layout";

function rows(prefix: string): WeekDayRecord[] {
  return weekDates(2026, 1).map((date, dayIndex) => ({
    dayIndex,
    date,
    category: "",
    content: `${prefix}${dayIndex + 1}`,
    stagePoints: "",
    coordination: "",
    planFinishDate: "",
    progress: "",
    remark: "",
  }));
}

describe("weekly report layout", () => {
  it("builds title, meta, header and two 7-row sections", () => {
    const lines = buildWeeklyLines(
      {
        year: 2026,
        week: 1,
        projectName: "无锡国药",
        writer: "曹铮",
        followedLastPlan: true,
        unfinished: "等待设备",
        reportDate: "2026-01-04",
      },
      rows("本周"),
      rows("下周"),
    );

    expect(lines).toHaveLength(18);
    expect(lines.map((line) => line.role)).toEqual([
      "Title",
      "Meta",
      "Meta",
      "DetailHeader",
      "WeekThis",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeekNext",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
      "WeeklyRow",
    ]);

    expect(lines[0].cells[0]).toBe("周工作总结计划");
    expect(lines[1].cells).toEqual([
      "项目名称",
      "无锡国药",
      "",
      "日期",
      "2026-01-04",
      "周数",
      "1",
      "",
    ]);
    expect(lines[2].cells).toEqual([
      "填写人",
      "曹铮",
      "",
      "是否按上周计划完成",
      "是",
      "未完成项",
      "等待设备",
      "",
    ]);
    expect(lines[3].cells[0]).toBe("类别");

    expect(lines[4]).toMatchObject({
      role: "WeekThis",
      mergeDownCols: [1],
      mergeDownCount: 7,
    });
    expect(lines[4].cells[0]).toBe("本周工作总结");
    expect(lines[4].cells[1]).toBe("周一");
    expect(lines[4].cells[2]).toBe("本周1");
    expect(lines[11]).toMatchObject({
      role: "WeekNext",
      mergeDownCols: [1],
      mergeDownCount: 7,
    });
    expect(lines[11].cells[0]).toBe("下周工作计划");
  });

  it("uses the expected file name", () => {
    expect(weeklyReportFileName(2026, 1)).toBe(
      "周工作总结计划_2026-W01.xlsx",
    );
  });
});
