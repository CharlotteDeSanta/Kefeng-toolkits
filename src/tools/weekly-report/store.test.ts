import { describe, expect, it } from "vitest";
import { MonthlyStorage } from "../monthly-report/services/storage";
import type { KeyValueStore } from "../monthly-report/services/storage";
import { WeeklyStorage } from "./services/storage";
import { WeeklyStore } from "./store";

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
  const storage = new WeeklyStorage(kv);
  const store = new WeeklyStore({
    storage,
    profileStorage,
    now: () => new Date(2026, 0, 4),
  });
  store.initialize();
  return { store };
}

describe("WeeklyStore", () => {
  it("starts on the current ISO week with the shared writer", () => {
    const { store } = createHarness();
    const snapshot = store.getSnapshot();

    expect(snapshot.year).toBe(2026);
    expect(snapshot.week).toBe(1);
    expect(snapshot.meta.writer).toBe("曹铮");
    expect(snapshot.thisWeek).toHaveLength(7);
    expect(snapshot.nextWeek).toHaveLength(7);
    expect(snapshot.thisWeek[0].date).toBe("2025-12-29");
  });

  it("saves a week and restores it after switching", () => {
    const { store } = createHarness();
    store.updateMeta({ projectName: "无锡国药" });
    store.updateEntry("this", 0, "content", "本周完成");
    store.switchWeek(2026, 2);
    store.switchWeek(2026, 1);

    expect(store.getSnapshot().meta.projectName).toBe("无锡国药");
    expect(store.getSnapshot().thisWeek[0].content).toBe("本周完成");
  });

  it("clamps the week when the next year has fewer ISO weeks", () => {
    const { store } = createHarness();
    store.switchWeek(2026, 53);
    store.switchWeek(2027, 53);

    expect(store.getSnapshot().year).toBe(2027);
    expect(store.getSnapshot().week).toBe(52);
  });

  it("builds an export payload with the selected week number", () => {
    const { store } = createHarness();
    const payload = store.getExportPayload();

    expect(payload.fileName).toBe("周工作总结计划_2026-W01.xlsx");
    expect(payload.lines[1].cells[6]).toBe("1");
    expect(payload.lines[4].cells[0]).toBe("本周工作总结");
  });
});
