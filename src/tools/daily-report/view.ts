import type { DailyField, DailySnapshot, Period } from "./types";
import { weekdayText } from "../monthly-report/calculations/work-calendar";
import "../monthly-report/styles.css";
import "./styles.css";

export interface DailyViewHandlers {
  onPeriodChange(period: Period): void;
  onDayChange(date: string, field: DailyField, value: string): void;
  onDefaultNameChange(name: string): void;
  onClear(): void;
  onExport(): void;
  onRetryHolidays(): void;
  onReveal(path: string): void;
}

export interface DailyView {
  render(snapshot: DailySnapshot): void;
  updateRow(date: string, snapshot: DailySnapshot): void;
  updateCalendar(snapshot: DailySnapshot): void;
  updateStatus(snapshot: DailySnapshot): void;
  setBusy(busy: boolean, text: string): void;
  showExportStatus(
    text: string,
    level: "info" | "success" | "error",
    path?: string,
  ): void;
  dispose(): void;
}

const HEADERS = [
  "日期",
  "星期",
  "今日完成",
  "明日计划",
  "项目技术负责人",
  "项目实施人员",
] as const;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function autoResize(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 40), 140)}px`;
}

export function createDailyView(
  container: HTMLElement,
  handlers: DailyViewHandlers,
): DailyView {
  container.replaceChildren();
  const root = element("section", "report-page daily-report");
  const abort = new AbortController();
  const signal = abort.signal;
  const rows = new Map<string, HTMLTableRowElement>();
  let lastSnapshot: DailySnapshot | null = null;
  let revealPath: string | null = null;

  // ---------- 工具栏 ----------
  const toolbar = element("div", "mr-toolbar");

  const yearField = element("label", "mr-field");
  yearField.append(element("span", "mr-field__label", "年份"));
  const yearSelect = element("select", "mr-select");
  yearSelect.dataset.role = "year";
  yearField.append(yearSelect);

  const monthField = element("label", "mr-field");
  monthField.append(element("span", "mr-field__label", "月份"));
  const monthSelect = element("select", "mr-select");
  monthSelect.dataset.role = "month";
  for (let month = 1; month <= 12; month += 1) {
    const option = element("option", undefined, String(month));
    option.value = String(month);
    monthSelect.append(option);
  }
  monthField.append(monthSelect);

  const title = element("div", "mr-title", "实施记录日报");
  const spacer = element("div", "mr-spacer");

  const nameField = element("label", "mr-field");
  nameField.append(element("span", "mr-field__label", "默认姓名"));
  const nameInput = element("input", "mr-input");
  nameInput.type = "text";
  nameInput.placeholder = "请输入姓名";
  nameInput.dataset.role = "name";
  nameField.append(nameInput);

  const actions = element("div", "mr-actions");
  const exportButton = element("button", "mr-button mr-button--primary", "导出 XLSX");
  exportButton.type = "button";
  exportButton.dataset.role = "export";
  const clearButton = element("button", "mr-button mr-button--danger", "清空表单");
  clearButton.type = "button";
  clearButton.dataset.role = "clear";
  actions.append(exportButton, clearButton);

  toolbar.append(
    yearField,
    monthField,
    title,
    spacer,
    nameField,
    actions,
  );

  // ---------- 明细表 ----------
  const tableWrap = element("div", "mr-table-wrap");
  const table = element("table", "mr-grid daily-grid");
  const colgroup = element("colgroup");
  for (const className of [
    "mr-col-date",
    "mr-col-weekday",
    "dr-col-text",
    "dr-col-text",
    "dr-col-person",
    "dr-col-person",
  ]) {
    colgroup.append(element("col", className));
  }
  const thead = element("thead");
  const headerRow = element("tr");
  for (const header of HEADERS) {
    headerRow.append(element("th", undefined, header));
  }
  thead.append(headerRow);
  const tbody = element("tbody");
  tbody.dataset.role = "rows";
  table.append(colgroup, thead, tbody);
  tableWrap.append(table);

  // ---------- 状态区 ----------
  const status = element("div", "mr-status");
  const warningText = element("span");
  warningText.dataset.role = "warning-text";
  const retryButton = element("button", "mr-link-button", "重试");
  retryButton.type = "button";
  retryButton.hidden = true;
  retryButton.addEventListener("click", () => handlers.onRetryHolidays(), {
    signal,
  });
  status.append(warningText, retryButton);

  const feedback = element("div", "mr-feedback");
  const busyText = element("span", "mr-busy");
  const exportStatus = element("span", "mr-export-status");
  exportStatus.dataset.role = "export-status";
  const revealButton = element("button", "mr-link-button", "在文件夹中显示");
  revealButton.type = "button";
  revealButton.hidden = true;
  revealButton.addEventListener(
    "click",
    () => {
      if (revealPath) {
        handlers.onReveal(revealPath);
      }
    },
    { signal },
  );
  feedback.append(busyText, exportStatus, revealButton);

  root.append(toolbar, tableWrap, status, feedback);
  container.append(root);

  // ---------- 事件 ----------
  yearSelect.addEventListener(
    "change",
    () => {
      handlers.onPeriodChange({
        year: Number(yearSelect.value),
        month: Number(monthSelect.value),
      });
    },
    { signal },
  );
  monthSelect.addEventListener(
    "change",
    () => {
      handlers.onPeriodChange({
        year: Number(yearSelect.value),
        month: Number(monthSelect.value),
      });
    },
    { signal },
  );
  nameInput.addEventListener(
    "input",
    () => handlers.onDefaultNameChange(nameInput.value),
    { signal },
  );
  exportButton.addEventListener("click", () => handlers.onExport(), { signal });
  clearButton.addEventListener("click", () => handlers.onClear(), { signal });

  tbody.addEventListener(
    "input",
    (event) => {
      const target = event.target;
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      const field = target.dataset.field as DailyField | undefined;
      const row = target.closest("tr[data-date]") as HTMLTableRowElement | null;
      if (!field || !row || !row.dataset.date) {
        return;
      }
      handlers.onDayChange(row.dataset.date, field, target.value);
      if (target instanceof HTMLTextAreaElement) {
        autoResize(target);
      }
    },
    { signal },
  );

  tbody.addEventListener(
    "focusout",
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }
      if (
        target.dataset.field !== "techLeader" &&
        target.dataset.field !== "implementer"
      ) {
        return;
      }
      const trimmed = target.value.trim();
      if (trimmed !== target.value) {
        target.value = trimmed;
      }
    },
    { signal },
  );

  // ---------- 渲染 ----------
  function createRow(day: DailySnapshot["days"][number]): HTMLTableRowElement {
    const row = element("tr");
    row.dataset.date = day.date;

    const dateCell = element("td", "mr-cell mr-cell--date", day.date);
    const weekdayCell = element(
      "td",
      "mr-cell mr-cell--weekday",
      weekdayText(day.date),
    );

    const doneCell = element("td", "mr-cell");
    const done = element("textarea", "mr-cell-textarea");
    done.dataset.field = "doneToday";
    done.rows = 2;
    done.value = day.doneToday;
    done.placeholder = "填写今日完成内容";
    doneCell.append(done);

    const planCell = element("td", "mr-cell");
    const plan = element("textarea", "mr-cell-textarea");
    plan.dataset.field = "planTomorrow";
    plan.rows = 2;
    plan.value = day.planTomorrow;
    plan.placeholder = "填写明日计划";
    planCell.append(plan);

    const leaderCell = element("td", "mr-cell");
    const leader = element("input", "mr-cell-input");
    leader.type = "text";
    leader.dataset.field = "techLeader";
    leader.value = day.techLeader;
    leader.placeholder = "项目技术负责人";
    leaderCell.append(leader);

    const implementerCell = element("td", "mr-cell");
    const implementer = element("input", "mr-cell-input");
    implementer.type = "text";
    implementer.dataset.field = "implementer";
    implementer.value = day.implementer;
    implementer.placeholder = "项目实施人员";
    implementerCell.append(implementer);

    row.append(
      dateCell,
      weekdayCell,
      doneCell,
      planCell,
      leaderCell,
      implementerCell,
    );
    return row;
  }

  function renderRows(snapshot: DailySnapshot): void {
    rows.clear();
    tbody.replaceChildren();
    for (const day of snapshot.days) {
      const row = createRow(day);
      row.classList.toggle("is-rest-day", snapshot.restDays.has(day.date));
      rows.set(day.date, row);
      tbody.append(row);
    }

    requestAnimationFrame(() => {
      for (const textarea of tbody.querySelectorAll<HTMLTextAreaElement>(
        "textarea.mr-cell-textarea",
      )) {
        autoResize(textarea);
      }
    });
  }

  function updateStatus(snapshot: DailySnapshot): void {
    lastSnapshot = snapshot;

    warningText.textContent = snapshot.warningText;
    status.classList.remove(
      "mr-status--info",
      "mr-status--normal",
      "mr-status--critical",
    );
    status.classList.add(`mr-status--${snapshot.warningLevel}`);
    status.classList.toggle("is-empty", snapshot.warningText.length === 0);
    retryButton.hidden = snapshot.holiday.status !== "unavailable";

    exportButton.disabled = !snapshot.canExport;
    clearButton.disabled = snapshot.exporting;
    exportButton.textContent = snapshot.exporting ? "正在导出…" : "导出 XLSX";
  }

  return {
    render(snapshot) {
      yearSelect.replaceChildren();
      for (const year of snapshot.years) {
        const option = element("option", undefined, String(year));
        option.value = String(year);
        yearSelect.append(option);
      }
      yearSelect.value = String(snapshot.period.year);
      monthSelect.value = String(snapshot.period.month);
      nameInput.value = snapshot.profile.employeeName;
      title.textContent = "实施记录日报";
      renderRows(snapshot);
      updateStatus(snapshot);
    },

    updateRow(date, snapshot) {
      const row = rows.get(date);
      if (row) {
        row.classList.toggle("is-rest-day", snapshot.restDays.has(date));
      }
      updateStatus(snapshot);
    },

    updateCalendar(snapshot) {
      for (const [date, row] of rows) {
        row.classList.toggle("is-rest-day", snapshot.restDays.has(date));
      }
      updateStatus(snapshot);
    },

    updateStatus,

    setBusy(busy, text) {
      busyText.textContent = text;
      exportButton.disabled = busy || !lastSnapshot?.canExport;
      clearButton.disabled = busy;
      if (busy) {
        exportButton.textContent = "正在导出…";
      } else if (lastSnapshot) {
        exportButton.textContent = "导出 XLSX";
      }
    },

    showExportStatus(text, level, path) {
      exportStatus.textContent = text;
      exportStatus.className = `mr-export-status mr-export-status--${level}`;
      revealPath = path ?? null;
      revealButton.hidden = revealPath === null;
    },

    dispose() {
      abort.abort();
      root.remove();
      rows.clear();
    },
  };
}
