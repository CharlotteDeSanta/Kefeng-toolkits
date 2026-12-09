import type {
  WeeklyField,
  WeeklySection,
  WeeklySnapshot,
} from "./types";
import { weekdayText } from "./calculations/week";
import "../monthly-report/styles.css";
import "./styles.css";

export interface WeeklyViewHandlers {
  onWeekChange(year: number, week: number): void;
  onMetaChange(patch: {
    projectName?: string;
    writer?: string;
    followedLastPlan?: boolean;
    unfinished?: string;
  }): void;
  onEntryChange(
    section: WeeklySection,
    dayIndex: number,
    field: WeeklyField,
    value: string,
  ): void;
  onClear(): void;
  onExport(): void;
  onReveal(path: string): void;
}

export interface WeeklyView {
  render(snapshot: WeeklySnapshot): void;
  updateStatus(snapshot: WeeklySnapshot): void;
  setBusy(busy: boolean, text: string): void;
  showExportStatus(
    text: string,
    level: "info" | "success" | "error",
    path?: string,
  ): void;
  dispose(): void;
}

const HEADERS = [
  "星期",
  "类别",
  "工作内容",
  "阶段要点",
  "需要协调的内容",
  "计划完成时间",
  "进度状态",
  "备注",
] as const;

const COLUMN_CLASSES = [
  "wr-col-weekday",
  "wr-col-category",
  "wr-col-content",
  "wr-col-stage",
  "wr-col-coord",
  "wr-col-plan",
  "wr-col-progress",
  "wr-col-remark",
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
  textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 40), 120)}px`;
}

function todayText(): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function createWeeklyView(
  container: HTMLElement,
  handlers: WeeklyViewHandlers,
): WeeklyView {
  container.replaceChildren();
  const root = element("section", "report-page weekly-report");
  const abort = new AbortController();
  const signal = abort.signal;
  let revealPath: string | null = null;

  // ---------- 工具栏 ----------
  const toolbar = element("div", "mr-toolbar");

  const yearField = element("label", "mr-field");
  yearField.append(element("span", "mr-field__label", "年份"));
  const yearSelect = element("select", "mr-select");
  yearField.append(yearSelect);

  const weekField = element("label", "mr-field");
  weekField.append(element("span", "mr-field__label", "周数"));
  const weekSelect = element("select", "mr-select");
  weekField.append(weekSelect);

  const rangeText = element("div", "wr-range");

  const projectField = element("label", "mr-field");
  projectField.append(element("span", "mr-field__label", "项目名称"));
  const projectInput = element("input", "mr-input");
  projectInput.type = "text";
  projectField.append(projectInput);

  const writerField = element("label", "mr-field");
  writerField.append(element("span", "mr-field__label", "填写人"));
  const writerInput = element("input", "mr-input");
  writerInput.type = "text";
  writerField.append(writerInput);

  const followedField = element("label", "mr-field");
  followedField.append(
    element("span", "mr-field__label", "是否按上周计划完成"),
  );
  const followedSelect = element("select", "mr-select");
  for (const value of ["是", "否"]) {
    const option = element("option", undefined, value);
    option.value = value;
    followedSelect.append(option);
  }
  followedField.append(followedSelect);

  const unfinishedField = element("label", "mr-field wr-field--wide");
  unfinishedField.append(element("span", "mr-field__label", "未完成项"));
  const unfinishedInput = element("input", "mr-input");
  unfinishedInput.type = "text";
  unfinishedField.append(unfinishedInput);

  const dateText = element("div", "wr-date");
  dateText.textContent = `填表日期 ${todayText()}`;

  const spacer = element("div", "mr-spacer");

  const actions = element("div", "mr-actions");
  const exportButton = element("button", "mr-button mr-button--primary", "导出 XLSX");
  exportButton.type = "button";
  const clearButton = element("button", "mr-button mr-button--danger", "清空表单");
  clearButton.type = "button";
  actions.append(exportButton, clearButton);

  toolbar.append(
    yearField,
    weekField,
    rangeText,
    projectField,
    writerField,
    followedField,
    unfinishedField,
    dateText,
    spacer,
    actions,
  );

  // ---------- 两个明细表 ----------
  const sections = element("div", "wr-sections");

  function createTable(section: WeeklySection): {
    wrapper: HTMLElement;
    table: HTMLTableElement;
  } {
    const wrapper = element("section", "wr-section");
    wrapper.dataset.section = section;
    wrapper.append(
      element(
        "h2",
        "wr-section__title",
        section === "this" ? "本周工作总结" : "下周工作计划",
      ),
    );

    const table = element("table", "mr-grid weekly-grid");
    const colgroup = element("colgroup");
    for (const className of COLUMN_CLASSES) {
      colgroup.append(element("col", className));
    }
    const thead = element("thead");
    const headerRow = element("tr");
    for (const header of HEADERS) {
      headerRow.append(element("th", undefined, header));
    }
    thead.append(headerRow);
    const tbody = element("tbody");
    tbody.dataset.section = section;
    table.append(colgroup, thead, tbody);
    wrapper.append(table);
    return { wrapper, table };
  }

  const thisTable = createTable("this");
  const nextTable = createTable("next");
  sections.append(thisTable.wrapper, nextTable.wrapper);
  root.append(toolbar, sections);

  // ---------- 状态区 ----------
  const status = element("div", "mr-status");
  const statusText = element("span");
  status.append(statusText);

  const feedback = element("div", "mr-feedback");
  const busyText = element("span", "mr-busy");
  const exportStatus = element("span", "mr-export-status");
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

  root.append(status, feedback);
  container.append(root);

  // ---------- 事件 ----------
  yearSelect.addEventListener(
    "change",
    () => {
      const year = Number(yearSelect.value);
      const week = Number(weekSelect.value);
      handlers.onWeekChange(year, week);
    },
    { signal },
  );
  weekSelect.addEventListener(
    "change",
    () => {
      const year = Number(yearSelect.value);
      const week = Number(weekSelect.value);
      handlers.onWeekChange(year, week);
    },
    { signal },
  );
  projectInput.addEventListener(
    "input",
    () => handlers.onMetaChange({ projectName: projectInput.value }),
    { signal },
  );
  writerInput.addEventListener(
    "input",
    () => handlers.onMetaChange({ writer: writerInput.value }),
    { signal },
  );
  followedSelect.addEventListener(
    "change",
    () =>
      handlers.onMetaChange({
        followedLastPlan: followedSelect.value === "是",
      }),
    { signal },
  );
  unfinishedInput.addEventListener(
    "input",
    () => handlers.onMetaChange({ unfinished: unfinishedInput.value }),
    { signal },
  );
  exportButton.addEventListener("click", () => handlers.onExport(), { signal });
  clearButton.addEventListener("click", () => handlers.onClear(), { signal });

  sections.addEventListener(
    "input",
    (event) => {
      const target = event.target;
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        return;
      }
      const field = target.dataset.field as WeeklyField | undefined;
      const row = target.closest("tr[data-day-index]") as HTMLTableRowElement | null;
      const tbody = target.closest<HTMLElement>("tbody");
      const section = tbody?.dataset.section as WeeklySection | undefined;
      if (!field || !row || !row.dataset.dayIndex || !section) {
        return;
      }
      handlers.onEntryChange(
        section,
        Number(row.dataset.dayIndex),
        field,
        target.value,
      );
      if (target instanceof HTMLTextAreaElement) {
        autoResize(target);
      }
    },
    { signal },
  );

  // ---------- 渲染 ----------
  function createRow(
    section: WeeklySection,
    dayIndex: number,
    date: string,
  ): HTMLTableRowElement {
    const row = element("tr");
    row.dataset.dayIndex = String(dayIndex);

    const weekdayCell = element(
      "td",
      "mr-cell mr-cell--weekday",
      `${weekdayText(dayIndex)} ${date.slice(5)}`,
    );

    const categoryCell = element("td", "mr-cell");
    const category = element("input", "mr-cell-input");
    category.type = "text";
    category.dataset.field = "category";
    categoryCell.append(category);

    const contentCell = element("td", "mr-cell");
    const content = element("textarea", "mr-cell-textarea");
    content.dataset.field = "content";
    content.rows = 2;
    content.placeholder = "填写工作内容";
    contentCell.append(content);

    const stageCell = element("td", "mr-cell");
    const stage = element("input", "mr-cell-input");
    stage.type = "text";
    stage.dataset.field = "stagePoints";
    stageCell.append(stage);

    const coordinationCell = element("td", "mr-cell");
    const coordination = element("input", "mr-cell-input");
    coordination.type = "text";
    coordination.dataset.field = "coordination";
    coordinationCell.append(coordination);

    const planCell = element("td", "mr-cell");
    const plan = element("input", "mr-cell-input");
    plan.type = "text";
    plan.dataset.field = "planFinishDate";
    planCell.append(plan);

    const progressCell = element("td", "mr-cell");
    const progress = element("input", "mr-cell-input");
    progress.type = "text";
    progress.dataset.field = "progress";
    progressCell.append(progress);

    const remarkCell = element("td", "mr-cell");
    const remark = element("input", "mr-cell-input");
    remark.type = "text";
    remark.dataset.field = "remark";
    remarkCell.append(remark);

    row.append(
      weekdayCell,
      categoryCell,
      contentCell,
      stageCell,
      coordinationCell,
      planCell,
      progressCell,
      remarkCell,
    );
    row.dataset.section = section;
    return row;
  }

  function fillTable(
    table: HTMLTableElement,
    section: WeeklySection,
    rows: WeeklySnapshot["thisWeek"],
  ): void {
    const tbody = table.querySelector("tbody");
    if (!tbody) {
      return;
    }
    tbody.replaceChildren();
    for (const entry of rows) {
      const row = createRow(section, entry.dayIndex, entry.date);
      const values: Record<WeeklyField, string> = {
        category: entry.category,
        content: entry.content,
        stagePoints: entry.stagePoints,
        coordination: entry.coordination,
        planFinishDate: entry.planFinishDate,
        progress: entry.progress,
        remark: entry.remark,
      };
      for (const [field, value] of Object.entries(values)) {
        const control = row.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          `[data-field="${field}"]`,
        );
        if (control) {
          control.value = value;
        }
      }
      tbody.append(row);
    }
  }

  function updateStatus(snapshot: WeeklySnapshot): void {
    const text = [snapshot.notice, snapshot.saveError ?? ""]
      .filter((item) => item.length > 0)
      .join("；");
    statusText.textContent = text;
    status.classList.remove(
      "mr-status--info",
      "mr-status--normal",
      "mr-status--critical",
    );
    status.classList.add(
      snapshot.saveError ? "mr-status--critical" : "mr-status--normal",
    );
    status.classList.toggle("is-empty", text.length === 0);

    exportButton.disabled = snapshot.exporting;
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
      yearSelect.value = String(snapshot.year);
      weekSelect.replaceChildren();
      for (const week of snapshot.weeks) {
        const option = element("option", undefined, `第 ${week} 周`);
        option.value = String(week);
        weekSelect.append(option);
      }
      weekSelect.value = String(snapshot.week);
      rangeText.textContent = snapshot.rangeText;
      projectInput.value = snapshot.meta.projectName;
      writerInput.value = snapshot.meta.writer;
      followedSelect.value = snapshot.meta.followedLastPlan ? "是" : "否";
      unfinishedInput.value = snapshot.meta.unfinished;

      fillTable(thisTable.table, "this", snapshot.thisWeek);
      fillTable(nextTable.table, "next", snapshot.nextWeek);
      requestAnimationFrame(() => {
        for (const textarea of root.querySelectorAll<HTMLTextAreaElement>(
          "textarea.mr-cell-textarea",
        )) {
          autoResize(textarea);
        }
      });
      updateStatus(snapshot);
    },

    updateStatus,

    setBusy(busy, text) {
      busyText.textContent = text;
      exportButton.disabled = busy;
      clearButton.disabled = busy;
      exportButton.textContent = busy ? "正在导出…" : "导出 XLSX";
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
    },
  };
}
