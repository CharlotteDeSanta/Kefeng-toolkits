import type { ThemePreference, ThemeSnapshot } from "../../theme";
import "./styles.css";

export interface SettingsViewHandlers {
  onThemeChange(preference: ThemePreference): void;
}

export interface SettingsView {
  render(snapshot: ThemeSnapshot): void;
  showStatus(text: string, level: "info" | "error"): void;
  dispose(): void;
}

interface ThemeOption {
  value: ThemePreference;
  label: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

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

function themeHint(snapshot: ThemeSnapshot): string {
  switch (snapshot.preference) {
    case "system":
      return `跟随系统：当前系统为${snapshot.system === "dark" ? "深色" : "浅色"}，界面会随系统自动切换。`;
    case "light":
      return "始终使用浅色界面，不随系统变化。";
    case "dark":
      return "始终使用暗色界面，不随系统变化。";
    default:
      return "";
  }
}

export function createSettingsView(
  container: HTMLElement,
  handlers: SettingsViewHandlers,
): SettingsView {
  container.replaceChildren();
  const abort = new AbortController();
  const signal = abort.signal;

  const page = element("section", "settings-page");

  const section = element("section", "settings-section");
  section.append(element("h2", "settings-section__title", "外观"));

  const card = element("div", "settings-card");
  const row = element("div", "settings-row");

  const rowText = element("div", "settings-row__text");
  const rowLabel = element("div", "settings-row__label", "暗色模式");
  rowLabel.id = "settings-theme-label";
  const rowHint = element("p", "settings-row__hint");
  rowHint.id = "settings-theme-hint";
  rowText.append(rowLabel, rowHint);

  const choice = element("div", "theme-choice");
  choice.setAttribute("role", "radiogroup");
  choice.setAttribute("aria-labelledby", rowLabel.id);
  choice.setAttribute("aria-describedby", rowHint.id);

  const inputs = new Map<ThemePreference, HTMLInputElement>();
  for (const option of THEME_OPTIONS) {
    const optionLabel = element("label", "theme-choice__option");
    const input = element("input");
    input.type = "radio";
    input.name = "settings-theme";
    input.value = option.value;
    input.addEventListener(
      "change",
      () => {
        if (input.checked) {
          handlers.onThemeChange(option.value);
        }
      },
      { signal },
    );
    optionLabel.append(
      input,
      element("span", "theme-choice__label", option.label),
    );
    choice.append(optionLabel);
    inputs.set(option.value, input);
  }

  row.append(rowText, choice);
  card.append(row);
  section.append(
    card,
    element("p", "settings-note", "设置保存在本机，重启应用后仍然生效。"),
  );

  const status = element("p", "settings-status");
  status.setAttribute("role", "status");
  status.hidden = true;

  page.append(section, status);
  container.append(page);

  return {
    render(snapshot) {
      for (const [value, input] of inputs) {
        input.checked = snapshot.preference === value;
      }
      rowHint.textContent = themeHint(snapshot);
    },

    showStatus(text, level) {
      status.textContent = text;
      status.dataset.level = level;
      status.hidden = text.length === 0;
    },

    dispose() {
      abort.abort();
      page.remove();
    },
  };
}
