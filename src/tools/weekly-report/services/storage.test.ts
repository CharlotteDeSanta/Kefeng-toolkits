import { describe, expect, it } from "vitest";
import { weekDates } from "../calculations/week";
import type { WeekDayRecord, WeeklyMeta } from "../types";
import { WEEKLY_STORAGE_KEYS, WeeklyStorage } from "./storage";
import type { KeyValueStore } from "../../monthly-report/services/storage";

class MemoryStore implements KeyValueStore {
  readonly values = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) {
      throw new Error("quota exceeded");
    }
    this.values.set(key, value);
  }
}

const META: WeeklyMeta = {
  projectName: "无锡国药",
  writer: "曹铮",
  followedLastPlan: true,
  unfinished: "等待设备",
};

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

describe("WeeklyStorage", () => {
  it("round-trips a week draft", () => {
    const kv = new MemoryStore();
    const storage = new WeeklyStorage(kv);
    const thisWeek = rows("本周");
    const nextWeek = rows("下周");

    expect(storage.saveDraft(2026, 1, META, thisWeek, nextWeek).ok).toBe(true);
    expect(kv.values.has(WEEKLY_STORAGE_KEYS.draft(2026, 1))).toBe(true);
    expect(storage.loadDraft(2026, 1)).toEqual({
      ok: true,
      value: {
        schemaVersion: 1,
        year: 2026,
        week: 1,
        meta: META,
        thisWeek,
        nextWeek,
      },
    });
  });

  it("rejects drafts with the wrong dates", () => {
    const kv = new MemoryStore();
    const storage = new WeeklyStorage(kv);
    const saved = rows("本周");
    saved[0] = { ...saved[0], date: "2026-01-05" };
    storage.saveDraft(2026, 1, META, saved, rows("下周"));

    expect(storage.loadDraft(2026, 1)).toEqual({
      ok: false,
      error: "周报草稿日期与当前周不匹配",
    });
  });

  it("rejects malformed JSON", () => {
    const kv = new MemoryStore();
    const storage = new WeeklyStorage(kv);
    kv.values.set(WEEKLY_STORAGE_KEYS.draft(2026, 1), "{");

    expect(storage.loadDraft(2026, 1).ok).toBe(false);
  });

  it("reports write failures", () => {
    const kv = new MemoryStore();
    const storage = new WeeklyStorage(kv);
    kv.failWrites = true;

    const result = storage.saveDraft(2026, 1, META, rows("本周"), rows("下周"));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("周报草稿保存失败");
    }
  });
});
