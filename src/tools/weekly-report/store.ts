import { createYearOptions } from "../monthly-report/calculations/work-calendar";
import type { MonthlyStorage } from "../monthly-report/services/storage";
import {
  buildWeeklyLines,
  weeklyReportFileName,
} from "./calculations/layout";
import {
  currentIsoWeek,
  lastIsoWeekOfYear,
  weekDates,
  weekRangeText,
} from "./calculations/week";
import type { WeeklyStorage } from "./services/storage";
import type {
  WeekDayRecord,
  WeeklyDraft,
  WeeklyField,
  WeeklyMeta,
  WeeklySection,
  WeeklySnapshot,
} from "./types";

export type WeeklyStoreEvent =
  | { type: "reload"; snapshot: WeeklySnapshot }
  | { type: "status"; snapshot: WeeklySnapshot };

type Listener = (event: WeeklyStoreEvent) => void;

export interface WeeklyStoreOptions {
  storage: WeeklyStorage;
  profileStorage: MonthlyStorage;
  now?: () => Date;
}

function keyOf(year: number, week: number): string {
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function parseKey(key: string): { year: number; week: number } | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) {
    return null;
  }
  return { year: Number(match[1]), week: Number(match[2]) };
}

function todayIso(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function cloneRecord(record: WeekDayRecord): WeekDayRecord {
  return { ...record };
}

function cloneMeta(meta: WeeklyMeta): WeeklyMeta {
  return { ...meta };
}

export class WeeklyStore {
  private readonly years: number[];
  private year: number;
  private week: number;
  private meta: WeeklyMeta;
  private thisWeek: WeekDayRecord[] = [];
  private nextWeek: WeekDayRecord[] = [];
  private dirty = false;
  private saveError: string | null = null;
  private notice = "";
  private exporting = false;
  private pending = new Map<string, WeeklyDraft>();
  private readonly listeners = new Set<Listener>();
  private initialized = false;

  constructor(private readonly options: WeeklyStoreOptions) {
    const now = options.now?.() ?? new Date();
    this.years = createYearOptions(now);
    const current = currentIsoWeek(now);
    this.year = current.year;
    this.week = current.week;
    this.meta = {
      projectName: "",
      writer: "",
      followedLastPlan: false,
      unfinished: "",
    };
  }

  initialize(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    const profile = this.options.profileStorage.loadProfile();
    if (profile.ok && profile.value) {
      this.meta = { ...this.meta, writer: profile.value.employeeName };
    }

    if (!this.years.includes(this.year)) {
      this.year = this.years[0] ?? this.year;
      this.week = 1;
    }

    this.loadWeek();
    this.emit({ type: "reload", snapshot: this.snapshot() });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): WeeklySnapshot {
    return this.snapshot();
  }

  isExporting(): boolean {
    return this.exporting;
  }

  setExporting(exporting: boolean): void {
    if (this.exporting === exporting) {
      return;
    }
    this.exporting = exporting;
    this.emit({ type: "status", snapshot: this.snapshot() });
  }

  switchWeek(year: number, week: number): void {
    if (!this.years.includes(year)) {
      return;
    }
    const last = lastIsoWeekOfYear(year);
    const target = Math.min(Math.max(week, 1), last);
    if (year === this.year && target === this.week) {
      return;
    }

    this.saveNow(false);
    this.year = year;
    this.week = target;
    this.loadWeek();
    this.emit({ type: "reload", snapshot: this.snapshot() });
  }

  updateMeta(patch: Partial<WeeklyMeta>): void {
    const next: WeeklyMeta = {
      projectName:
        typeof patch.projectName === "string"
          ? patch.projectName
          : this.meta.projectName,
      writer:
        typeof patch.writer === "string" ? patch.writer : this.meta.writer,
      followedLastPlan:
        typeof patch.followedLastPlan === "boolean"
          ? patch.followedLastPlan
          : this.meta.followedLastPlan,
      unfinished:
        typeof patch.unfinished === "string"
          ? patch.unfinished
          : this.meta.unfinished,
    };
    if (
      next.projectName === this.meta.projectName &&
      next.writer === this.meta.writer &&
      next.followedLastPlan === this.meta.followedLastPlan &&
      next.unfinished === this.meta.unfinished
    ) {
      return;
    }

    this.meta = next;
    this.dirty = true;
    this.emit({ type: "status", snapshot: this.snapshot() });
  }

  updateEntry(
    section: WeeklySection,
    dayIndex: number,
    field: WeeklyField,
    value: string,
  ): void {
    const rows = section === "this" ? this.thisWeek : this.nextWeek;
    const entry = rows.find((row) => row.dayIndex === dayIndex);
    if (!entry) {
      return;
    }
    if (entry[field] === value) {
      return;
    }

    entry[field] = value;
    this.dirty = true;
    this.emit({ type: "status", snapshot: this.snapshot() });
  }

  clearWeek(): void {
    this.thisWeek = this.createRows();
    this.nextWeek = this.createRows();
    this.dirty = true;
    this.notice = "";
    this.emit({ type: "reload", snapshot: this.snapshot() });
  }

  getExportPayload(): {
    fileName: string;
    lines: ReturnType<typeof buildWeeklyLines>;
  } {
    const reportDate = todayIso();
    return {
      fileName: weeklyReportFileName(this.year, this.week),
      lines: buildWeeklyLines(
        {
          ...cloneMeta(this.meta),
          year: this.year,
          week: this.week,
          reportDate,
        },
        this.thisWeek,
        this.nextWeek,
      ),
    };
  }

  saveNow(emit = true): void {
    const hasWork = this.dirty || this.pending.size > 0;
    if (!hasWork) {
      return;
    }

    const errors: string[] = [];
    const currentKey = keyOf(this.year, this.week);
    let currentHandled = false;

    if (this.dirty) {
      currentHandled = true;
      const snapshot = this.draftSnapshot();
      const result = this.options.storage.saveDraft(
        this.year,
        this.week,
        snapshot.meta,
        snapshot.thisWeek,
        snapshot.nextWeek,
      );
      if (result.ok) {
        this.dirty = false;
        this.pending.delete(currentKey);
      } else {
        errors.push(result.error);
        this.pending.set(currentKey, snapshot);
      }
    }

    for (const [key, draft] of [...this.pending]) {
      if (currentHandled && key === currentKey) {
        continue;
      }
      const parsed = parseKey(key);
      if (!parsed) {
        this.pending.delete(key);
        continue;
      }
      const result = this.options.storage.saveDraft(
        parsed.year,
        parsed.week,
        draft.meta,
        draft.thisWeek,
        draft.nextWeek,
      );
      if (result.ok) {
        this.pending.delete(key);
      } else {
        errors.push(result.error);
      }
    }

    this.saveError = errors[0] ?? null;

    if (emit) {
      this.emit({ type: "status", snapshot: this.snapshot() });
    }
  }

  flush(): void {
    this.saveNow(false);
  }

  dispose(): void {
    this.flush();
    this.listeners.clear();
  }

  private createRows(): WeekDayRecord[] {
    const dates = weekDates(this.year, this.week);
    return dates.map((date, dayIndex) => ({
      dayIndex,
      date,
      category: "",
      content: "",
      stagePoints: "",
      coordination: "",
      planFinishDate: "",
      progress: "",
      remark: "",
    }));
  }

  private loadWeek(): void {
    const key = keyOf(this.year, this.week);
    const pending = this.pending.get(key);
    if (pending) {
      this.meta = cloneMeta(pending.meta);
      this.thisWeek = pending.thisWeek.map(cloneRecord);
      this.nextWeek = pending.nextWeek.map(cloneRecord);
      this.dirty = true;
      this.notice = `已恢复未保存的 ${key} 周报草稿`;
      return;
    }

    const draft = this.options.storage.loadDraft(this.year, this.week);
    if (!draft.ok) {
      this.thisWeek = this.createRows();
      this.nextWeek = this.createRows();
      this.dirty = false;
      this.notice = `${draft.error}，已生成空白周报`;
      return;
    }

    if (draft.value) {
      this.meta = cloneMeta(draft.value.meta);
      this.thisWeek = draft.value.thisWeek.map(cloneRecord);
      this.nextWeek = draft.value.nextWeek.map(cloneRecord);
      this.dirty = false;
      this.notice = `已恢复 ${key} 周报草稿`;
      return;
    }

    this.thisWeek = this.createRows();
    this.nextWeek = this.createRows();
    this.dirty = false;
    this.notice = "";
  }

  private draftSnapshot(): WeeklyDraft {
    return {
      schemaVersion: 1,
      year: this.year,
      week: this.week,
      meta: cloneMeta(this.meta),
      thisWeek: this.thisWeek.map(cloneRecord),
      nextWeek: this.nextWeek.map(cloneRecord),
    };
  }

  private snapshot(): WeeklySnapshot {
    const weeks = Array.from(
      { length: lastIsoWeekOfYear(this.year) },
      (_, index) => index + 1,
    );
    return {
      year: this.year,
      week: this.week,
      years: [...this.years],
      weeks,
      monday: weekDates(this.year, this.week)[0],
      rangeText: weekRangeText(this.year, this.week),
      meta: cloneMeta(this.meta),
      thisWeek: this.thisWeek.map(cloneRecord),
      nextWeek: this.nextWeek.map(cloneRecord),
      dirty: this.dirty,
      notice: this.notice,
      saveError: this.saveError,
      exporting: this.exporting,
    };
  }

  private emit(event: WeeklyStoreEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("周报状态更新失败", error);
      }
    }
  }
}
