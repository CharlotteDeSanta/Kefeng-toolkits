import type {
  KeyValueStore,
  StorageResult,
} from "./tools/monthly-report/services/storage";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

/** 主题偏好与后续设置项共用同一份本地设置文件。 */
export const SETTINGS_STORAGE_KEY = "kefeng-toolkits:settings:v1";
const SCHEMA_VERSION = 1;

export const DEFAULT_THEME_PREFERENCE: ThemePreference = "system";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

/** 把用户偏好与系统当前主题合成为实际生效的主题。 */
export function resolveTheme(
  preference: ThemePreference,
  system: ResolvedTheme,
): ResolvedTheme {
  return preference === "system" ? system : preference;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 读取主题偏好；文件缺失或损坏时由调用方回退到默认值。 */
export function loadThemePreference(
  store: KeyValueStore,
): StorageResult<ThemePreference> {
  let raw: string | null;
  try {
    raw = store.getItem(SETTINGS_STORAGE_KEY);
  } catch (error) {
    return { ok: false, error: `读取设置失败：${errorMessage(error)}` };
  }
  if (raw === null) {
    return { ok: true, value: DEFAULT_THEME_PREFERENCE };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isObject(parsed) || parsed.schemaVersion !== SCHEMA_VERSION) {
      return { ok: false, error: "设置文件格式无效" };
    }
    if (!isThemePreference(parsed.theme)) {
      return { ok: false, error: "主题设置无效" };
    }
    return { ok: true, value: parsed.theme };
  } catch (error) {
    return { ok: false, error: `设置解析失败：${errorMessage(error)}` };
  }
}

/** 保存主题偏好，并保留设置文件中已有的其他字段。 */
export function saveThemePreference(
  store: KeyValueStore,
  preference: ThemePreference,
): StorageResult<void> {
  try {
    const file: Record<string, unknown> = {};
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isObject(parsed)) {
          Object.assign(file, parsed);
        }
      } catch {
        // 旧设置损坏时按空文件重写，避免阻止本次保存。
      }
    }
    file.schemaVersion = SCHEMA_VERSION;
    file.theme = preference;
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(file));
    return { ok: true, value: undefined };
  } catch (error) {
    return { ok: false, error: `保存设置失败：${errorMessage(error)}` };
  }
}

export interface ThemeSnapshot {
  preference: ThemePreference;
  /** 系统当前主题，用于“跟随系统”时的界面提示。 */
  system: ResolvedTheme;
  /** 实际生效的主题，即写入 <html data-theme> 的值。 */
  resolved: ResolvedTheme;
}

export interface ThemeMediaQuery {
  readonly matches: boolean;
  addEventListener(
    type: "change",
    listener: (event: MediaQueryListEvent) => void,
  ): void;
  removeEventListener(
    type: "change",
    listener: (event: MediaQueryListEvent) => void,
  ): void;
}

export interface ThemeControllerOptions {
  store: KeyValueStore;
  media: ThemeMediaQuery;
  root: Pick<HTMLElement, "dataset">;
}

export type ThemeListener = (snapshot: ThemeSnapshot) => void;

/**
 * 主题状态机：读取/保存偏好、监听系统深浅色变化，并把结果写入
 * <html data-theme>。CSS 只依赖该属性，不再重复写暗色媒体查询。
 */
export class ThemeController {
  private preference: ThemePreference;
  private readonly listeners = new Set<ThemeListener>();
  private readonly handleMediaChange = (): void => {
    if (this.preference !== "system") {
      return;
    }
    this.apply();
    this.notify();
  };

  constructor(private readonly options: ThemeControllerOptions) {
    const loaded = loadThemePreference(options.store);
    this.preference = loaded.ok
      ? loaded.value
      : DEFAULT_THEME_PREFERENCE;
    options.media.addEventListener("change", this.handleMediaChange);
    this.apply();
  }

  getSnapshot(): ThemeSnapshot {
    const system: ResolvedTheme = this.options.media.matches
      ? "dark"
      : "light";
    return {
      preference: this.preference,
      system,
      resolved: resolveTheme(this.preference, system),
    };
  }

  setPreference(preference: ThemePreference): StorageResult<void> {
    if (preference !== this.preference) {
      this.preference = preference;
      this.apply();
      this.notify();
    }
    return saveThemePreference(this.options.store, preference);
  }

  subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.options.media.removeEventListener("change", this.handleMediaChange);
    this.listeners.clear();
  }

  private apply(): void {
    this.options.root.dataset.theme = this.getSnapshot().resolved;
  }

  private notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

let controller: ThemeController | null = null;

/** 首屏渲染前初始化，确保应用骨架与工具页使用同一份主题。 */
export function initTheme(): ThemeController {
  if (!controller) {
    controller = new ThemeController({
      store: window.localStorage,
      media: window.matchMedia("(prefers-color-scheme: dark)"),
      root: document.documentElement,
    });
  }
  return controller;
}

export function getThemeController(): ThemeController {
  return initTheme();
}
