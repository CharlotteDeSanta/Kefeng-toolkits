import { describe, expect, it } from "vitest";
import { daysInMonth, isoDate } from "../../monthly-report/calculations/work-calendar";
import type { DailyRecord } from "../types";
import { DailyStorage, DAILY_STORAGE_KEYS } from "./storage";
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

function days(count: number): DailyRecord[] {
  return Array.from({ length: count }, (_, index) => ({
    date: isoDate(2026, 9, index + 1),
    doneToday: `完成 ${index + 1}`,
    planTomorrow: `计划 ${index + 1}`,
    techLeader: "曹铮",
    implementer: "曹铮",
  }));
}

describe("DailyStorage", () => {
  it("round-trips a month draft", () => {
    const kv = new MemoryStore();
    const storage = new DailyStorage(kv);
    const period = { year: 2026, month: 9 };
    const records = days(daysInMonth(2026, 9));

    expect(storage.saveDraft(period, records).ok).toBe(true);
    expect(kv.values.has(DAILY_STORAGE_KEYS.draft(period))).toBe(true);
    expect(storage.loadDraft(period)).toEqual({
      ok: true,
      value: { schemaVersion: 1, year: 2026, month: 9, days: records },
    });
  });

  it("rejects drafts with the wrong day count", () => {
    const kv = new MemoryStore();
    const storage = new DailyStorage(kv);
    const period = { year: 2026, month: 9 };
    storage.saveDraft(period, days(28));

    expect(storage.loadDraft(period)).toEqual({
      ok: false,
      error: "日报草稿天数与当前月份不匹配",
    });
  });

  it("rejects malformed JSON", () => {
    const kv = new MemoryStore();
    const storage = new DailyStorage(kv);
    kv.values.set(DAILY_STORAGE_KEYS.draft({ year: 2026, month: 9 }), "{");

    const result = storage.loadDraft({ year: 2026, month: 9 });
    expect(result.ok).toBe(false);
  });

  it("reports write failures", () => {
    const kv = new MemoryStore();
    const storage = new DailyStorage(kv);
    kv.failWrites = true;

    const result = storage.saveDraft({ year: 2026, month: 9 }, days(30));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("日报草稿保存失败");
    }
  });
});
