import type {
  HolidayInfo,
  Profile,
  WarningLevel,
} from "../monthly-report/types";

export interface Period {
  year: number;
  month: number;
}

export interface DailyRecord {
  /** ISO 日期，YYYY-MM-DD。 */
  date: string;
  doneToday: string;
  planTomorrow: string;
  techLeader: string;
  implementer: string;
}

export type DailyField =
  | "doneToday"
  | "planTomorrow"
  | "techLeader"
  | "implementer";

export interface DailyDraft {
  schemaVersion: 1;
  year: number;
  month: number;
  days: DailyRecord[];
}

export interface DailySnapshot {
  period: Period;
  years: number[];
  profile: Profile;
  days: DailyRecord[];
  restDays: Set<string>;
  holiday: HolidayInfo;
  dirty: boolean;
  saveError: string | null;
  notice: string;
  exporting: boolean;
  canExport: boolean;
  warningText: string;
  warningLevel: WarningLevel;
}
