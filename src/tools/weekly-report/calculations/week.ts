export interface IsoWeek {
  year: number;
  week: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function mondayOfIsoWeekDate(year: number, week: number): Date {
  const jan4 = new Date(year, 0, 4);
  const offset = (jan4.getDay() + 6) % 7;
  const firstMonday = new Date(year, 0, 4 - offset);
  firstMonday.setDate(firstMonday.getDate() + (week - 1) * 7);
  return firstMonday;
}

/** 某年 ISO 第 week 周的周一（ISO 日期）。 */
export function mondayOfIsoWeek(year: number, week: number): string {
  return toIsoDate(mondayOfIsoWeekDate(year, week));
}

/** 某日期所属的 ISO 周（周一为一周开始，跨年归属周四所在年）。 */
export function isoWeekOf(date: Date): IsoWeek {
  const value = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (value.getDay() + 6) % 7;
  const thursday = new Date(value.getTime() + (3 - offset) * DAY_MS);
  const year = thursday.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const firstMonday = new Date(
    year,
    0,
    4 - ((jan4.getDay() + 6) % 7),
  );
  const week =
    Math.floor(
      Math.round((thursday.getTime() - firstMonday.getTime()) / DAY_MS) / 7,
    ) + 1;
  return { year, week };
}

/** 某年最后一个 ISO 周数（52 或 53）。 */
export function lastIsoWeekOfYear(year: number): number {
  return isoWeekOf(new Date(year, 11, 28)).week;
}

/** 周一到周日的 7 个 ISO 日期。 */
export function weekDates(year: number, week: number): string[] {
  const monday = mondayOfIsoWeekDate(year, week);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return toIsoDate(date);
  });
}

export function weekdayText(dayIndex: number): string {
  return ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][
    dayIndex
  ] ?? "";
}

/** 形如 2026-W01（12-29 ~ 01-04）。 */
export function weekRangeText(year: number, week: number): string {
  const monday = mondayOfIsoWeekDate(year, week);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  const short = (date: Date): string =>
    `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  return `${year}-W${pad2(week)}（${short(monday)} ~ ${short(sunday)}）`;
}

/** 当前日期所在的 ISO 年/周。 */
export function currentIsoWeek(now: Date = new Date()): IsoWeek {
  return isoWeekOf(now);
}
