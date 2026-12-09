import type { WeeklyDraft, WeekDayRecord, WeeklyMeta } from "../types";
import { weekDates } from "../calculations/week";
import type {
  KeyValueStore,
  StorageResult,
} from "../../monthly-report/services/storage";

const PREFIX = "kefeng-toolkits:weekly-report:v1";
const SCHEMA_VERSION = 1;

export const WEEKLY_STORAGE_KEYS = {
  draft(year: number, week: number): string {
    return `${PREFIX}:draft:${year}-W${String(week).padStart(2, "0")}`;
  },
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWeekDayRecord(value: unknown): value is WeekDayRecord {
  if (!isObject(value)) {
    return false;
  }
  return (
    typeof value.dayIndex === "number" &&
    value.dayIndex >= 0 &&
    value.dayIndex <= 6 &&
    typeof value.date === "string" &&
    typeof value.category === "string" &&
    typeof value.content === "string" &&
    typeof value.stagePoints === "string" &&
    typeof value.coordination === "string" &&
    typeof value.planFinishDate === "string" &&
    typeof value.progress === "string" &&
    typeof value.remark === "string"
  );
}

function isWeeklyMeta(value: unknown): value is WeeklyMeta {
  if (!isObject(value)) {
    return false;
  }
  return (
    typeof value.projectName === "string" &&
    typeof value.writer === "string" &&
    typeof value.followedLastPlan === "boolean" &&
    typeof value.unfinished === "string"
  );
}

function isWeeklyDraft(value: unknown): value is WeeklyDraft {
  if (!isObject(value)) {
    return false;
  }
  return (
    value.schemaVersion === SCHEMA_VERSION &&
    typeof value.year === "number" &&
    typeof value.week === "number" &&
    isWeeklyMeta(value.meta) &&
    Array.isArray(value.thisWeek) &&
    value.thisWeek.length === 7 &&
    value.thisWeek.every(isWeekDayRecord) &&
    Array.isArray(value.nextWeek) &&
    value.nextWeek.length === 7 &&
    value.nextWeek.every(isWeekDayRecord)
  );
}

function cloneRecord(record: WeekDayRecord): WeekDayRecord {
  return {
    dayIndex: record.dayIndex,
    date: record.date,
    category: record.category,
    content: record.content,
    stagePoints: record.stagePoints,
    coordination: record.coordination,
    planFinishDate: record.planFinishDate,
    progress: record.progress,
    remark: record.remark,
  };
}

function validateDates(
  year: number,
  week: number,
  rows: readonly WeekDayRecord[],
): boolean {
  const dates = weekDates(year, week);
  return rows.every(
    (row, index) => row.dayIndex === index && row.date === dates[index],
  );
}

/** 周报草稿的本地持久化，按 ISO 周独立存档。 */
export class WeeklyStorage {
  constructor(private readonly store: KeyValueStore) {}

  loadDraft(year: number, week: number): StorageResult<WeeklyDraft | null> {
    let raw: string | null;
    try {
      raw = this.store.getItem(WEEKLY_STORAGE_KEYS.draft(year, week));
    } catch (error) {
      return { ok: false, error: `读取周报草稿失败：${errorMessage(error)}` };
    }
    if (raw === null) {
      return { ok: true, value: null };
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isWeeklyDraft(parsed)) {
        return { ok: false, error: "周报草稿格式无效" };
      }
      if (parsed.year !== year || parsed.week !== week) {
        return { ok: false, error: "周报草稿与当前周不匹配" };
      }
      if (
        !validateDates(year, week, parsed.thisWeek) ||
        !validateDates(year, week, parsed.nextWeek)
      ) {
        return { ok: false, error: "周报草稿日期与当前周不匹配" };
      }
      return { ok: true, value: parsed };
    } catch (error) {
      return { ok: false, error: `周报草稿解析失败：${errorMessage(error)}` };
    }
  }

  saveDraft(
    year: number,
    week: number,
    meta: WeeklyMeta,
    thisWeek: readonly WeekDayRecord[],
    nextWeek: readonly WeekDayRecord[],
  ): StorageResult<void> {
    const draft: WeeklyDraft = {
      schemaVersion: SCHEMA_VERSION,
      year,
      week,
      meta: { ...meta },
      thisWeek: thisWeek.map(cloneRecord),
      nextWeek: nextWeek.map(cloneRecord),
    };
    try {
      this.store.setItem(
        WEEKLY_STORAGE_KEYS.draft(year, week),
        JSON.stringify(draft),
      );
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: `周报草稿保存失败：${errorMessage(error)}` };
    }
  }
}
