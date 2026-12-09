import type { ToolHandle } from "../../tools";
import { getThemeController } from "../../theme";
import { createSettingsView } from "./view";

export function mountSettings(container: HTMLElement): ToolHandle {
  const theme = getThemeController();
  const view = createSettingsView(container, {
    onThemeChange(preference) {
      const result = theme.setPreference(preference);
      view.showStatus(
        result.ok ? "" : result.error,
        result.ok ? "info" : "error",
      );
    },
  });

  const unsubscribe = theme.subscribe((snapshot) => view.render(snapshot));
  view.render(theme.getSnapshot());

  return {
    dispose() {
      unsubscribe();
      view.dispose();
    },
  };
}
