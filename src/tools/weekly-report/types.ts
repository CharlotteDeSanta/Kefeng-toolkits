export interface WeekDayRecord {
  /** 0 = 周一 … 6 = 周日。 */
  dayIndex: number;
  /** ISO 日期，YYYY-MM-DD。 */
  date: string;
  category: string;
  content: string;
  stagePoints: string;
  coordination: string;
  planFinishDate: string;
  progress: string;
  remark: string;
}

export interface WeeklyMeta {
  projectName: string;
  writer: string;
  followedLastPlan: boolean;
  unfinished: string;
}

export interface WeeklyDraft {
  schemaVersion: 1;
  year: number;
  week: number;
  meta: WeeklyMeta;
  thisWeek: WeekDayRecord[];
  nextWeek: WeekDayRecord[];
}

export type WeeklySection = "this" | "next";

export type WeeklyField =
  | "category"
  | "content"
  | "stagePoints"
  | "coordination"
  | "planFinishDate"
  | "progress"
  | "remark";

export interface WeeklySnapshot {
  year: number;
  week: number;
  years: number[];
  weeks: number[];
  monday: string;
  rangeText: string;
  meta: WeeklyMeta;
  thisWeek: WeekDayRecord[];
  nextWeek: WeekDayRecord[];
  dirty: boolean;
  notice: string;
  saveError: string | null;
  exporting: boolean;
}
