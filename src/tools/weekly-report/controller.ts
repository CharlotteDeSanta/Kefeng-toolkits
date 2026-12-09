import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm } from "@tauri-apps/plugin-dialog";
import type { ToolHandle } from "../../tools";
import { MonthlyStorage } from "../monthly-report/services/storage";
import { revealExport, saveXlsx } from "../monthly-report/services/save-file";
import { buildReportWorkbookBytes } from "../monthly-report/services/xlsx-export";
import { WeeklyStorage } from "./services/storage";
import { WeeklyStore, type WeeklyStoreEvent } from "./store";
import { createWeeklyView } from "./view";

const WEEKLY_COLUMN_WIDTHS = [12, 14, 46, 12, 12, 11, 11, 10];

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export function mountWeeklyReport(container: HTMLElement): ToolHandle {
  const storage = new WeeklyStorage(window.localStorage);
  const profileStorage = new MonthlyStorage(window.localStorage);
  const store = new WeeklyStore({ storage, profileStorage });

  const view = createWeeklyView(container, {
    onWeekChange: (year, week) => store.switchWeek(year, week),
    onMetaChange: (patch) => store.updateMeta(patch),
    onEntryChange: (section, dayIndex, field, value) =>
      store.updateEntry(section, dayIndex, field, value),
    onClear: () => {
      void clearWeek();
    },
    onExport: () => {
      void exportReport();
    },
    onReveal: (path) => {
      void revealExport(path).catch((error: unknown) => {
        view.showExportStatus(
          error instanceof Error ? error.message : String(error),
          "error",
        );
      });
    },
  });

  const unsubscribe = store.subscribe((event: WeeklyStoreEvent) => {
    switch (event.type) {
      case "reload":
        view.render(event.snapshot);
        break;
      case "status":
        view.updateStatus(event.snapshot);
        break;
    }
  });

  async function clearWeek(): Promise<void> {
    if (store.isExporting()) {
      return;
    }
    const snapshot = store.getSnapshot();
    const message = `确定清空 ${snapshot.year}-W${String(snapshot.week).padStart(2, "0")} 周报的全部填写内容？`;

    let confirmed: boolean;
    try {
      confirmed = await confirm(message, {
        title: "清空表单",
        kind: "warning",
      });
    } catch {
      confirmed = window.confirm(message);
    }

    if (confirmed) {
      store.clearWeek();
    }
  }

  async function exportReport(): Promise<void> {
    if (store.isExporting()) {
      return;
    }

    const payload = store.getExportPayload();
    store.saveNow(true);
    store.setExporting(true);
    view.setBusy(true, "正在导出，请稍候……");
    view.showExportStatus("", "info");

    try {
      await nextFrame();
      const bytes = await buildReportWorkbookBytes(payload.lines, {
        columnWidths: WEEKLY_COLUMN_WIDTHS,
        freezeRows: 4,
      });
      const result = await saveXlsx(payload.fileName, bytes);

      if (result.canceled) {
        view.showExportStatus("已取消导出", "info");
        return;
      }
      view.showExportStatus(`已导出：${result.path}`, "success", result.path);
    } catch (error) {
      view.showExportStatus(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      store.setExporting(false);
      view.setBusy(false, "");
    }
  }

  store.initialize();

  const autosave = window.setInterval(() => store.saveNow(true), 10_000);
  const onBeforeUnload = (): void => store.flush();
  const onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      store.flush();
    }
  };

  window.addEventListener("beforeunload", onBeforeUnload);
  document.addEventListener("visibilitychange", onVisibilityChange);

  let unlistenClose: (() => void) | null = null;
  if (isTauri()) {
    getCurrentWindow()
      .onCloseRequested(() => {
        try {
          store.flush();
        } catch (error) {
          console.error("关闭前保存周报失败", error);
        }
      })
      .then((unlisten) => {
        unlistenClose = unlisten;
      })
      .catch((error: unknown) => {
        console.warn("注册周报窗口关闭保存失败", error);
      });
  }

  let disposed = false;
  return {
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      unsubscribe();
      window.clearInterval(autosave);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unlistenClose?.();
      store.dispose();
      view.dispose();
    },
  };
}
