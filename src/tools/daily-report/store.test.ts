import { describe, expect, it } from "vitest";
import { HolidayService } from "../monthly-report/services/holiday-service";
import { MonthlyStorage } from "../monthly-report/services/storage";
import type { KeyValueStore } from "../monthly-report/services/storage";
import { DailyStorage } from "./services/storage";
import { DailyStore } from "./store";

class MemoryStore implements KeyValueStore {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function createHarness() {
  const kv = new MemoryStore();
  const profileStorage = new MonthlyStorage(kv);
  profileStorage.saveProfile({ employeeName: "曹铮", level: "新进工程师" });
  const storage = new DailyStorage(kv);
  const holidays = new HolidayService(
    profileStorage,
    () => Promise.reject(new Error("offline")),
  );
  const store = new DailyStore({
    storage,
    profileStorage,
    holidays,
    now: () => new Date(2026, 8, 19),
  });
  store.initialize();
  return { store, profileStorage };
}

describe("DailyStore", () => {
  it("creates the month with the shared default name", () => {
    const { store } = createHarness();
    const snapshot = store.getSnapshot();

    expect(snapshot.period).toEqual({ year: 2026, month: 9 });
    expect(snapshot.days).toHaveLength(30);
    expect(snapshot.days[0].date).toBe("2026-09-01");
    expect(snapshot.days[0].techLeader).toBe("曹铮");
    expect(snapshot.days[0].implementer).toBe("曹铮");
    expect(snapshot.restDays.has("2026-09-05")).toBe(true);
    expect(snapshot.restDays.has("2026-09-04")).toBe(false);
  });

  it("saves a month and restores it after switching away", () => {
    const { store } = createHarness();
    store.updateDay("2026-09-01", "doneToday", "完成 A");
    store.switchPeriod({ year: 2026, month: 10 });
    store.switchPeriod({ year: 2026, month: 9 });

    expect(store.getSnapshot().days[0].doneToday).toBe("完成 A");
  });

  it("keeps the default name across cleared months", () => {
    const { store } = createHarness();
    store.setDefaultName("张三");
    store.switchPeriod({ year: 2026, month: 10 });
    store.clearMonth();

    expect(store.getSnapshot().days[0].techLeader).toBe("张三");
    expect(store.getSnapshot().days[0].implementer).toBe("张三");
  });

  it("blocks export when the default name is empty", () => {
    const { store } = createHarness();
    store.setDefaultName("");

    expect(store.getValidationErrors()).toEqual([
      "请填写姓名（日报的技术负责人/实施人员默认取该姓名）",
    ]);
  });

  it("builds the daily export payload", () => {
    const { store } = createHarness();
    store.updateDay("2026-09-01", "doneToday", "完成 A");
    store.updateDay("2026-09-01", "planTomorrow", "计划 B");
    const payload = store.getExportPayload();

    expect(payload.fileName).toBe("实施记录日报_2026-09.xlsx");
    expect(payload.lines[2].cells[2]).toBe("完成 A");
    expect(payload.lines[3].cells[2]).toBe("计划 B");
  });
});
