import type { DailyDraft, DailyRecord, Period } from "../types";
import { daysInMonth, isoDate } from "../../monthly-report/calculations/work-calendar";
import type {
  KeyValueStore,
  StorageResult,
} from "../../monthly-report/services/storage";

const PREFIX = "kefeng-toolkits:daily-report:v1";
const SCHEMA_VERSION = 1;

export const DAILY_STORAGE_KEYS = {
  draft(period: Period): string {
    return `${PREFIX}:draft:${period.year}-${String(period.month).padStart(2, "0")}`;
  },
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDailyRecord(value: unknown): value is DailyRecord {
  if (!isObject(value)) {
    return false;
  }
  return (
    typeof value.date === "string" &&
    typeof value.doneToday === "string" &&
    typeof value.planTomorrow === "string" &&
    typeof value.techLeader === "string" &&
    typeof value.implementer === "string"
  );
}

function isDailyDraft(value: unknown): value is DailyDraft {
  if (!isObject(value)) {
    return false;
  }
  return (
    value.schemaVersion === SCHEMA_VERSION &&
    typeof value.year === "number" &&
    typeof value.month === "number" &&
    Array.isArray(value.days) &&
    value.days.every(isDailyRecord)
  );
}

function cloneRecord(record: DailyRecord): DailyRecord {
  return {
    date: record.date,
    doneToday: record.doneToday,
    planTomorrow: record.planTomorrow,
    techLeader: record.techLeader,
    implementer: record.implementer,
  };
}

/** 日报草稿的本地持久化，按月独立存档。 */
export class DailyStorage {
  constructor(private readonly store: KeyValueStore) {}

  loadDraft(period: Period): StorageResult<DailyDraft | null> {
    let raw: string | null;
    try {
      raw = this.store.getItem(DAILY_STORAGE_KEYS.draft(period));
    } catch (error) {
      return { ok: false, error: `读取日报草稿失败：${errorMessage(error)}` };
    }
    if (raw === null) {
      return { ok: true, value: null };
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isDailyDraft(parsed)) {
        return { ok: false, error: "日报草稿格式无效" };
      }
      if (parsed.year !== period.year || parsed.month !== period.month) {
        return { ok: false, error: "日报草稿与当前月份不匹配" };
      }
      const expectedCount = daysInMonth(period.year, period.month);
      if (parsed.days.length !== expectedCount) {
        return { ok: false, error: "日报草稿天数与当前月份不匹配" };
      }
      for (let index = 0; index < parsed.days.length; index += 1) {
        const expected = isoDate(period.year, period.month, index + 1);
        if (parsed.days[index].date !== expected) {
          return { ok: false, error: "日报草稿日期与当前月份不匹配" };
        }
      }
      return { ok: true, value: parsed };
    } catch (error) {
      return { ok: false, error: `日报草稿解析失败：${errorMessage(error)}` };
    }
  }

  saveDraft(period: Period, days: readonly DailyRecord[]): StorageResult<void> {
    const draft: DailyDraft = {
      schemaVersion: SCHEMA_VERSION,
      year: period.year,
      month: period.month,
      days: days.map(cloneRecord),
    };
    try {
      this.store.setItem(
        DAILY_STORAGE_KEYS.draft(period),
        JSON.stringify(draft),
      );
      return { ok: true, value: undefined };
    } catch (error) {
      return { ok: false, error: `日报草稿保存失败：${errorMessage(error)}` };
    }
  }
}
