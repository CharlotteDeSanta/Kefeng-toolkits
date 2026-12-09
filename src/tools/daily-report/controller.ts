import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm } from "@tauri-apps/plugin-dialog";
import type { ToolHandle } from "../../tools";
import { HolidayService } from "../monthly-report/services/holiday-service";
import { MonthlyStorage } from "../monthly-report/services/storage";
import { revealExport, saveXlsx } from "../monthly-report/services/save-file";
import { buildReportWorkbookBytes } from "../monthly-report/services/xlsx-export";
import { DailyStorage } from "./services/storage";
import { DailyStore, type DailyStoreEvent } from "./store";
import { createDailyView } from "./view";

const DAILY_COLUMN_WIDTHS = [12, 14, 46, 14, 14];

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export function mountDailyReport(container: HTMLElement): ToolHandle {
  const storage = new DailyStorage(window.localStorage);
  const profileStorage = new MonthlyStorage(window.localStorage);
  const holidays = new HolidayService(profileStorage);
  const store = new DailyStore({ storage, profileStorage, holidays });

  const view = createDailyView(container, {
    onPeriodChange: (period) => store.switchPeriod(period),
    onDayChange: (date, field, value) => store.updateDay(date, field, value),
    onDefaultNameChange: (name) => store.setDefaultName(name),
    onClear: () => {
      void clearMonth();
    },
    onExport: () => {
      void exportReport();
    },
    onRetryHolidays: () => store.retryHolidays(),
    onReveal: (path) => {
      void revealExport(path).catch((error: unknown) => {
        view.showExportStatus(
          error instanceof Error ? error.message : String(error),
          "error",
        );
      });
    },
  });

  const unsubscribe = store.subscribe((event: DailyStoreEvent) => {
    switch (event.type) {
      case "reload":
        view.render(event.snapshot);
        break;
      case "row":
        view.updateRow(event.date, event.snapshot);
        break;
      case "calendar":
        view.updateCalendar(event.snapshot);
        break;
      case "status":
        view.updateStatus(event.snapshot);
        break;
    }
  });

  async function clearMonth(): Promise<void> {
    if (store.isExporting()) {
      return;
    }
    const { year, month } = store.getPeriod();
    const message = `确定清空 ${year} 年 ${month} 月的全部日报内容？`;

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
      store.clearMonth();
    }
  }

  async function exportReport(): Promise<void> {
    if (store.isExporting()) {
      return;
    }

    const errors = store.getValidationErrors();
    if (errors.length > 0) {
      view.showExportStatus(errors.join("；"), "error");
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
        columnWidths: DAILY_COLUMN_WIDTHS,
        freezeRows: 2,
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
          console.error("关闭前保存日报失败", error);
        }
      })
      .then((unlisten) => {
        unlistenClose = unlisten;
      })
      .catch((error: unknown) => {
        console.warn("注册日报窗口关闭保存失败", error);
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
