import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_PREFERENCE,
  SETTINGS_STORAGE_KEY,
  ThemeController,
  isThemePreference,
  loadThemePreference,
  resolveTheme,
  saveThemePreference,
  type ThemeMediaQuery,
  type ThemePreference,
  type ThemeSnapshot,
} from "./theme";
import type { KeyValueStore } from "./tools/monthly-report/services/storage";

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

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

class FakeMedia implements ThemeMediaQuery {
  matches = false;
  private readonly listeners = new Set<
    (event: MediaQueryListEvent) => void
  >();

  addEventListener(
    _type: "change",
    listener: (event: MediaQueryListEvent) => void,
  ): void {
    this.listeners.add(listener);
  }

  removeEventListener(
    _type: "change",
    listener: (event: MediaQueryListEvent) => void,
  ): void {
    this.listeners.delete(listener);
  }

  emit(): void {
    for (const listener of this.listeners) {
      listener({ matches: this.matches } as MediaQueryListEvent);
    }
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}

function createRoot(): Pick<HTMLElement, "dataset"> {
  return { dataset: {} as DOMStringMap };
}

describe("theme preference", () => {
  it("recognises only the three supported preferences", () => {
    expect(isThemePreference("system")).toBe(true);
    expect(isThemePreference("light")).toBe(true);
    expect(isThemePreference("dark")).toBe(true);
    expect(isThemePreference("auto")).toBe(false);
    expect(isThemePreference(null)).toBe(false);
  });

  it("resolves system preference against the current system theme", () => {
    expect(resolveTheme("system", "dark")).toBe("dark");
    expect(resolveTheme("system", "light")).toBe("light");
    expect(resolveTheme("dark", "light")).toBe("dark");
    expect(resolveTheme("light", "dark")).toBe("light");
  });

  it("uses the default when no settings file exists", () => {
    const store = new MemoryStore();
    expect(loadThemePreference(store)).toEqual({
      ok: true,
      value: DEFAULT_THEME_PREFERENCE,
    });
  });

  it("loads a saved preference", () => {
    const store = new MemoryStore();
    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, theme: "dark" }),
    );
    expect(loadThemePreference(store)).toEqual({ ok: true, value: "dark" });
  });

  it("rejects corrupt or unsupported settings files", () => {
    const store = new MemoryStore();
    store.setItem(SETTINGS_STORAGE_KEY, "{not-json");
    expect(loadThemePreference(store).ok).toBe(false);

    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 2, theme: "dark" }),
    );
    expect(loadThemePreference(store).ok).toBe(false);

    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, theme: "sepia" }),
    );
    expect(loadThemePreference(store).ok).toBe(false);
  });

  it("saves the preference and keeps unrelated settings fields", () => {
    const store = new MemoryStore();
    store.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, theme: "system", futureSetting: true }),
    );

    expect(saveThemePreference(store, "light")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(
      JSON.parse(store.getItem(SETTINGS_STORAGE_KEY) ?? "null"),
    ).toEqual({
      schemaVersion: 1,
      theme: "light",
      futureSetting: true,
    });
  });

  it("reports storage write failures", () => {
    const store = new MemoryStore();
    store.failWrites = true;
    expect(saveThemePreference(store, "dark")).toEqual({
      ok: false,
      error: "保存设置失败：quota exceeded",
    });
  });
});

describe("ThemeController", () => {
  function setup(savedTheme?: ThemePreference): {
    controller: ThemeController;
    root: Pick<HTMLElement, "dataset">;
    media: FakeMedia;
    store: MemoryStore;
    snapshots: ThemeSnapshot[];
  } {
    const store = new MemoryStore();
    if (savedTheme) {
      store.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ schemaVersion: 1, theme: savedTheme }),
      );
    }
    const media = new FakeMedia();
    const root = createRoot();
    const controller = new ThemeController({ store, media, root });
    const snapshots: ThemeSnapshot[] = [];
    controller.subscribe((snapshot) => snapshots.push(snapshot));
    return { controller, root, media, store, snapshots };
  }

  it("applies the saved preference on startup", () => {
    const { root, controller } = setup("dark");
    expect(controller.getSnapshot()).toEqual({
      preference: "dark",
      system: "light",
      resolved: "dark",
    });
    expect(root.dataset.theme).toBe("dark");
  });

  it("reports both the system and the resolved theme", () => {
    const { controller, media } = setup();

    expect(controller.getSnapshot()).toEqual({
      preference: "system",
      system: "light",
      resolved: "light",
    });

    media.matches = true;
    expect(controller.getSnapshot()).toEqual({
      preference: "system",
      system: "dark",
      resolved: "dark",
    });
  });

  it("updates immediately and persists when the preference changes", () => {
    const { controller, root, store, snapshots } = setup();

    expect(controller.setPreference("dark").ok).toBe(true);
    expect(root.dataset.theme).toBe("dark");
    expect(snapshots[snapshots.length - 1]?.resolved).toBe("dark");
    expect(
      JSON.parse(store.getItem(SETTINGS_STORAGE_KEY) ?? "null"),
    ).toEqual({ schemaVersion: 1, theme: "dark" });

    expect(controller.setPreference("light").ok).toBe(true);
    expect(root.dataset.theme).toBe("light");
  });

  it("follows system changes only while the preference is system", () => {
    const { controller, root, media, snapshots } = setup();

    media.matches = true;
    media.emit();
    expect(root.dataset.theme).toBe("dark");
    expect(snapshots[snapshots.length - 1]).toEqual({
      preference: "system",
      system: "dark",
      resolved: "dark",
    });

    controller.setPreference("light");
    const countAfterChange = snapshots.length;
    media.matches = true;
    media.emit();
    expect(root.dataset.theme).toBe("light");
    expect(snapshots.length).toBe(countAfterChange);

    controller.setPreference("system");
    expect(root.dataset.theme).toBe("dark");
  });

  it("stops listening after dispose", () => {
    const { controller, root, media } = setup();
    expect(media.listenerCount).toBe(1);

    controller.dispose();
    expect(media.listenerCount).toBe(0);

    media.matches = true;
    media.emit();
    expect(root.dataset.theme).toBe("light");
  });
});
