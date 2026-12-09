import type { Period, DailyRecord } from "../types";
import type { ReportLine, WorkCalendar } from "../../monthly-report/types";

const COLUMN_COUNT = 5;

function row(...values: string[]): string[] {
  const cells = new Array<string>(COLUMN_COUNT).fill("");
  values.forEach((value, index) => {
    if (index < COLUMN_COUNT) {
      cells[index] = value;
    }
  });
  return cells;
}

/** 日报文件名：实施记录日报_{年}-{月}.xlsx（与旧版一致）。 */
export function dailyReportFileName(period: Period): string {
  return `实施记录日报_${period.year}-${String(period.month).padStart(2, "0")}.xlsx`;
}

/**
 * 与旧版 DailyReportLayoutBuilder 一致的 5 列布局：
 * 标题 → 表头 → 每天两行（今日完成 / 明日计划）。
 * 日期、技术负责人、实施人员列在每天的两行之间向下合并。
 */
export function buildDailyLines(
  days: readonly DailyRecord[],
  calendar: WorkCalendar,
): ReportLine[] {
  const lines: ReportLine[] = [
    {
      role: "Title",
      cells: row("实施记录日报"),
      columnCount: COLUMN_COUNT,
    },
    {
      role: "DetailHeader",
      cells: row(
        "日期",
        "完成/计划",
        "每日完成内容",
        "项目技术负责人",
        "项目实施人员",
      ),
      columnCount: COLUMN_COUNT,
    },
  ];

  for (const day of days) {
    lines.push({
      role: "DailyDone",
      cells: row(
        day.date,
        "今日完成",
        day.doneToday,
        day.techLeader,
        day.implementer,
      ),
      restDay: calendar.isRestDay(day.date),
      mergeDownCols: [1, 4, 5],
      mergeDownCount: 2,
      columnCount: COLUMN_COUNT,
    });
    lines.push({
      role: "DailyPlan",
      cells: row("", "明日计划", day.planTomorrow, "", ""),
      columnCount: COLUMN_COUNT,
    });
  }

  return lines;
}
