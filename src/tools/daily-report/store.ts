import {
  DEFAULT_ENGINEER_LEVEL,
  type HolidayInfo,
  type Profile,
  type WarningLevel,
} from "../monthly-report/types";
import {
  createYearOptions,
  daysInMonth,
  isoDate,
} from "../monthly-report/calculations/work-calendar";
import type { HolidayService } from "../monthly-report/services/holiday-service";
import type { MonthlyStorage } from "../monthly-report/services/storage";
import { buildDailyLines, dailyReportFileName } from "./calculations/layout";
import type { DailyStorage } from "./services/storage";
import type {
  DailyField,
  DailyRecord,
  DailySnapshot,
  Period,
} from "./types";

export type DailyStoreEvent =
  | { type: "reload"; snapshot: DailySnapshot }
  | { type: "row"; date: string; snapshot: DailySnapshot }
  | { type: "calendar"; snapshot: DailySnapshot }
  | { type: "status"; snapshot: DailySnapshot };

type Listener = (event: DailyStoreEvent) => void;

export interface DailyStoreOptions {
  storage: DailyStorage;
  profileStorage: MonthlyStorage;
  holidays: HolidayService;
  now?: () => Date;
}

function periodKey(period: Period): string {
  return `${period.year}-${String(period.month).padStart(2, "0")}`;
}

function parsePeriodKey(key: string): Period | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) {
    return null;
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return null;
  }
  return { year: Number(match[1]), month };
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

export class DailyStore {
  private readonly years: number[];
  private period: Period;
  private profile: Profile = {
    employeeName: "",
    level: DEFAULT_ENGINEER_LEVEL,
  };
  private days: DailyRecord[] = [];
  private restDays = new Set<string>();
  private holidayInfo: HolidayInfo;
  private dirty = false;
  private draftSaveError: string | null = null;
  private profileSaveError: string | null = null;
  private storageNotice = "";
  private notice = "";
  private exporting = false;
  private pendingDrafts = new Map<string, DailyRecord[]>();
  private holidayGeneration = 0;
  private readonly listeners = new Set<Listener>();
  private initialized = false;

  constructor(private readonly options: DailyStoreOptions) {
    const now = options.now?.() ?? new Date();
    this.period = { year: now.getFullYear(), month: now.getMonth() + 1 };
    this.years = createYearOptions(now);
    this.holidayInfo = options.holidays.describeInitial(this.period.year);
  }

  initialize(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    const profile = this.options.profileStorage.loadProfile();
    if (profile.ok) {
      if (profile.value) {
        this.profile = profile.value;
      }
    } else {
      this.storageNotice = profile.error;
    }

    this.loadMonth();
    this.holidayInfo = this.options.holidays.describeInitial(this.period.year);
    this.recomputeRestDays();
    this.emit({ type: "reload", snapshot: this.snapshot() });

    if (this.holidayInfo.loading) {
      void this.ensureHolidays(this.period.year);
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getPeriod(): Period {
    return { ...this.period };
  }

  getSnapshot(): DailySnapshot {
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

  switchPeriod(next: Period): void {
    if (next.year === this.period.year && next.month === this.period.month) {
      return;
    }
    if (!this.years.includes(next.year) || next.month < 1 || next.month > 12) {
      return;
    }

    this.saveNow(false);
    this.period = { year: next.year, month: next.month };
    this.loadMonth();

    const initial = this.options.holidays.describeInitial(this.period.year);
    this.holidayInfo = initial;
    this.recomputeRestDays();
    this.emit({ type: "reload", snapshot: this.snapshot() });

    if (initial.loading) {
      void this.ensureHolidays(this.period.year);
    }
  }

  updateDay(date: string, field: DailyField, value: string): void {
    const index = this.days.findIndex((day) => day.date === date);
    if (index < 0) {
      return;
    }

    const normalized =
      field === "doneToday" || field === "planTomorrow"
        ? value
        : value.trim();
    const current = this.days[index];
    if (current[field] === normalized) {
      return;
    }

    this.days[index] = { ...current, [field]: normalized };
    this.dirty = true;
    this.emit({
      type: "row",
      date,
      snapshot: this.snapshot(),
    });
  }

  setDefaultName(name: string): void {
    const employeeName = name.trim();
    if (this.profile.employeeName === employeeName) {
      return;
    }

    this.profile = { ...this.profile, employeeName };
    const result = this.options.profileStorage.saveProfile(this.profile);
    this.profileSaveError = result.ok ? null : result.error;
    this.emit({ type: "status", snapshot: this.snapshot() });
  }

  clearMonth(): void {
    this.days = this.createEmptyDays();
    this.dirty = true;
    this.notice = "";
    this.recomputeRestDays();
    this.emit({ type: "reload", snapshot: this.snapshot() });
  }

  retryHolidays(): void {
    if (this.holidayInfo.status !== "unavailable") {
      return;
    }
    this.holidayInfo = {
      year: this.period.year,
      status: "loading",
      message: "",
      reliable: false,
      loading: true,
    };
    this.recomputeRestDays();
    this.emit({ type: "status", snapshot: this.snapshot() });
    void this.ensureHolidays(this.period.year);
  }

  getValidationErrors(): string[] {
    if (this.profile.employeeName.trim().length === 0) {
      return ["请填写姓名（日报的技术负责人/实施人员默认取该姓名）"];
    }
    return [];
  }

  getExportPayload(): {
    fileName: string;
    lines: ReturnType<typeof buildDailyLines>;
  } {
    return {
      fileName: dailyReportFileName(this.period),
      lines: buildDailyLines(this.days, this.options.holidays.calendar),
    };
  }

  saveNow(emit = true): void {
    const hasWork = this.dirty || this.pendingDrafts.size > 0;
    if (!hasWork) {
      return;
    }

    const errors: string[] = [];
    const currentKey = periodKey(this.period);
    let currentHandled = false;

    if (this.dirty) {
      currentHandled = true;
      const result = this.options.storage.saveDraft(this.period, this.days);
      if (result.ok) {
        this.dirty = false;
        this.pendingDrafts.delete(currentKey);
      } else {
        errors.push(result.error);
        this.pendingDrafts.set(currentKey, this.days.map(cloneRecord));
      }
    }

    for (const [key, days] of [...this.pendingDrafts]) {
      if (currentHandled && key === currentKey) {
        continue;
      }
      const period = parsePeriodKey(key);
      if (!period) {
        this.pendingDrafts.delete(key);
        continue;
      }
      const result = this.options.storage.saveDraft(period, days);
      if (result.ok) {
        this.pendingDrafts.delete(key);
      } else {
        errors.push(result.error);
      }
    }

    this.draftSaveError = errors[0] ?? null;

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

  private createEmptyDays(): DailyRecord[] {
    const count = daysInMonth(this.period.year, this.period.month);
    const name = this.profile.employeeName;
    return Array.from({ length: count }, (_, index) => ({
      date: isoDate(this.period.year, this.period.month, index + 1),
      doneToday: "",
      planTomorrow: "",
      techLeader: name,
      implementer: name,
    }));
  }

  private loadMonth(): void {
    const key = periodKey(this.period);
    const pending = this.pendingDrafts.get(key);
    if (pending) {
      this.days = pending.map(cloneRecord);
      this.dirty = true;
      this.notice = `已恢复未保存的 ${this.period.year} 年 ${this.period.month} 月日报草稿`;
      this.recomputeRestDays();
      return;
    }

    const draft = this.options.storage.loadDraft(this.period);
    if (!draft.ok) {
      this.days = this.createEmptyDays();
      this.dirty = false;
      this.notice = `${draft.error}，已生成空白日报`;
      this.recomputeRestDays();
      return;
    }

    if (draft.value) {
      this.days = draft.value.days.map(cloneRecord);
      this.dirty = false;
      this.notice = `已恢复 ${this.period.year} 年 ${this.period.month} 月日报草稿`;
      this.recomputeRestDays();
      return;
    }

    this.days = this.createEmptyDays();
    this.dirty = false;
    this.notice = "";
    this.recomputeRestDays();
  }

  private recomputeRestDays(): void {
    const restDays = new Set<string>();
    for (const day of this.days) {
      if (this.options.holidays.calendar.isRestDay(day.date)) {
        restDays.add(day.date);
      }
    }
    this.restDays = restDays;
  }

  private async ensureHolidays(year: number): Promise<void> {
    const generation = ++this.holidayGeneration;
    const result = await this.options.holidays.ensure(year);

    if (generation !== this.holidayGeneration || this.period.year !== year) {
      return;
    }

    this.holidayInfo = {
      year,
      status: result.status,
      message: result.message,
      reliable: result.reliable,
      loading: false,
    };
    this.recomputeRestDays();
    this.emit({ type: "calendar", snapshot: this.snapshot() });
  }

  private canExport(): boolean {
    return !this.exporting && this.profile.employeeName.trim().length > 0;
  }

  private buildWarning(): { text: string; level: WarningLevel } {
    const parts: string[] = [];
    let level: WarningLevel = "normal";
    let hasNormal = false;

    if (this.holidayInfo.loading) {
      parts.push(`正在加载 ${this.holidayInfo.year} 年节假日数据…`);
      level = "info";
    } else if (this.holidayInfo.status === "unavailable") {
      parts.push(
        `${this.holidayInfo.message}。日报仅按周末标记休息日，导出仍可继续`,
      );
      hasNormal = true;
    }

    if (this.storageNotice) {
      parts.push(this.storageNotice);
      hasNormal = true;
    }
    if (this.notice) {
      parts.push(this.notice);
      hasNormal = true;
    }
    if (this.draftSaveError) {
      parts.push(this.draftSaveError);
      level = "critical";
    }
    if (this.profileSaveError) {
      parts.push(this.profileSaveError);
      level = "critical";
    }

    if (level !== "critical") {
      level = hasNormal ? "normal" : "info";
    }

    return { text: parts.join("；"), level };
  }

  private snapshot(): DailySnapshot {
    const warning = this.buildWarning();
    return {
      period: { ...this.period },
      years: [...this.years],
      profile: { ...this.profile },
      days: this.days.map(cloneRecord),
      restDays: new Set(this.restDays),
      holiday: { ...this.holidayInfo },
      dirty: this.dirty,
      saveError: this.draftSaveError ?? this.profileSaveError,
      notice: this.notice,
      exporting: this.exporting,
      canExport: this.canExport(),
      warningText: warning.text,
      warningLevel: warning.level,
    };
  }

  private emit(event: DailyStoreEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("日报状态更新失败", error);
      }
    }
  }
}
