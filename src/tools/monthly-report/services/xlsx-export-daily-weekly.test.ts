import { describe, expect, it } from "vitest";
import * as ExcelJS from "exceljs";
import { WorkCalendarRegistry } from "../calculations/work-calendar";
import { buildDailyLines } from "../../daily-report/calculations/layout";
import type { DailyRecord } from "../../daily-report/types";
import { buildWeeklyLines } from "../../weekly-report/calculations/layout";
import { weekDates } from "../../weekly-report/calculations/week";
import type { WeekDayRecord } from "../../weekly-report/types";
import { buildReportWorkbookBytes } from "./xlsx-export";

function fillArgb(cell: ExcelJS.Cell): string | undefined {
  const fill = cell.fill as { fgColor?: { argb?: string } } | undefined;
  return fill?.fgColor?.argb;
}

function dailyRecords(): DailyRecord[] {
  return [
    {
      date: "2026-09-04",
      doneToday: "完成 A",
      planTomorrow: "计划 B",
      techLeader: "曹铮",
      implementer: "曹铮",
    },
    {
      date: "2026-09-05",
      doneToday: "周末加班",
      planTomorrow: "计划 C",
      techLeader: "曹铮",
      implementer: "曹铮",
    },
  ];
}

function weeklyRows(prefix: string): WeekDayRecord[] {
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

describe("daily XLSX export", () => {
  it("writes 5 columns with two-row merges and rest-day fill", async () => {
    const lines = buildDailyLines(dailyRecords(), new WorkCalendarRegistry());
    const bytes = await buildReportWorkbookBytes(lines, {
      columnWidths: [12, 14, 46, 14, 14],
      freezeRows: 2,
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as never);
    const sheet = workbook.getWorksheet("报表");
    expect(sheet).toBeDefined();
    if (!sheet) {
      return;
    }

    expect(sheet.views?.[0]).toMatchObject({ state: "frozen", ySplit: 2 });
    expect([1, 2, 3, 4, 5].map((column) => sheet.getColumn(column).width))
      .toEqual([12, 14, 46, 14, 14]);

    expect(sheet.getCell("A1").value).toBe("实施记录日报");
    expect(sheet.getCell("A1").isMerged).toBe(true);
    expect(sheet.getCell("E1").isMerged).toBe(true);
    expect(sheet.getCell("A2").font.bold).toBe(true);
    expect(fillArgb(sheet.getCell("A2"))).toBe("FFD9E1F2");

    expect(sheet.getCell("A3").value).toBe("2026-09-04");
    expect(sheet.getCell("A3").isMerged).toBe(true);
    expect(sheet.getCell("A4").isMerged).toBe(true);
    expect(sheet.getCell("D3").isMerged).toBe(true);
    expect(sheet.getCell("D4").isMerged).toBe(true);
    expect(sheet.getCell("E3").isMerged).toBe(true);
    expect(sheet.getCell("C3").alignment.wrapText).toBe(true);

    // 2026-09-05 是周六，第二天的日期格标红。
    expect(fillArgb(sheet.getCell("A5"))).toBe("FFFEE2E2");
  });
});

describe("weekly XLSX export", () => {
  it("writes 8 columns with merged section labels", async () => {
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
      weeklyRows("本周"),
      weeklyRows("下周"),
    );
    const bytes = await buildReportWorkbookBytes(lines, {
      columnWidths: [12, 14, 46, 12, 12, 11, 11, 10],
      freezeRows: 4,
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as never);
    const sheet = workbook.getWorksheet("报表");
    expect(sheet).toBeDefined();
    if (!sheet) {
      return;
    }

    expect(sheet.views?.[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(sheet.getCell("A1").value).toBe("周工作总结计划");
    expect(sheet.getCell("A1").isMerged).toBe(true);
    expect(sheet.getCell("A2").value).toBe("项目名称");
    expect(sheet.getCell("G2").value).toBe("1");
    expect(fillArgb(sheet.getCell("A4"))).toBe("FFD9E1F2");

    expect(sheet.getCell("A5").value).toBe("本周工作总结");
    expect(sheet.getCell("A5").isMerged).toBe(true);
    expect(sheet.getCell("A11").isMerged).toBe(true);
    expect(sheet.getCell("A12").value).toBe("下周工作计划");
    expect(sheet.getCell("A12").isMerged).toBe(true);
    expect(sheet.getCell("A18").isMerged).toBe(true);
    expect(sheet.getCell("C5").alignment.wrapText).toBe(true);
    expect(fillArgb(sheet.getCell("A5"))).toBe("FFD9E1F2");
    expect(sheet.getCell("C5").value).toBe("本周1");
  });
});
