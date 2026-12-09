import type { WeekDayRecord, WeeklyMeta } from "../types";
import type { ReportLine } from "../../monthly-report/types";
import { weekdayText } from "./week";

export interface WeeklyLayoutMeta extends WeeklyMeta {
  year: number;
  week: number;
  /** 填表日期，格式 YYYY-MM-DD。 */
  reportDate: string;
}

const COLUMN_COUNT = 8;

function row(...values: string[]): string[] {
  const cells = new Array<string>(COLUMN_COUNT).fill("");
  values.forEach((value, index) => {
    if (index < COLUMN_COUNT) {
      cells[index] = value;
    }
  });
  return cells;
}

export function weeklyReportFileName(year: number, week: number): string {
  return `周工作总结计划_${year}-W${String(week).padStart(2, "0")}.xlsx`;
}

function addSection(
  lines: ReportLine[],
  label: string,
  role: "WeekThis" | "WeekNext",
  rows: readonly WeekDayRecord[],
): void {
  rows.forEach((entry, index) => {
    const first = index === 0;
    lines.push({
      role: first ? role : "WeeklyRow",
      cells: row(
        first ? label : "",
        weekdayText(entry.dayIndex),
        entry.content,
        entry.stagePoints,
        entry.coordination,
        entry.planFinishDate,
        entry.progress,
        entry.remark,
      ),
      mergeDownCols: first ? [1] : undefined,
      mergeDownCount: first ? rows.length : 1,
      columnCount: COLUMN_COUNT,
    });
  });
}

/**
 * 与旧版 WeeklyReportLayoutBuilder 一致的 8 列布局。
 * 旧版未写入周数（始终为 0），这里显式使用当前选择的 ISO 周。
 */
export function buildWeeklyLines(
  meta: WeeklyLayoutMeta,
  thisWeek: readonly WeekDayRecord[],
  nextWeek: readonly WeekDayRecord[],
): ReportLine[] {
  const lines: ReportLine[] = [
    {
      role: "Title",
      cells: row("周工作总结计划"),
      columnCount: COLUMN_COUNT,
    },
    {
      role: "Meta",
      cells: row(
        "项目名称",
        meta.projectName,
        "",
        "日期",
        meta.reportDate,
        "周数",
        String(meta.week),
        "",
      ),
      columnCount: COLUMN_COUNT,
    },
    {
      role: "Meta",
      cells: row(
        "填写人",
        meta.writer,
        "",
        "是否按上周计划完成",
        meta.followedLastPlan ? "是" : "否",
        "未完成项",
        meta.unfinished,
        "",
      ),
      columnCount: COLUMN_COUNT,
    },
    {
      role: "DetailHeader",
      cells: row(
        "类别",
        "星期",
        "工作内容",
        "阶段要点",
        "需要协调的内容",
        "计划完成时间",
        "进度状态",
        "备注",
      ),
      columnCount: COLUMN_COUNT,
    },
  ];

  addSection(lines, "本周工作总结", "WeekThis", thisWeek);
  addSection(lines, "下周工作计划", "WeekNext", nextWeek);

  return lines;
}
