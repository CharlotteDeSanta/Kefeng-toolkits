import type { Tool } from "../../tools";
import { mountSettings } from "./controller";

export const settingsTool: Tool = {
  id: "settings",
  name: "设置",
  description: "调整应用外观与通用偏好。",
  icon: `
    <path d="M4 6h9" />
    <path d="M17 6h3" />
    <path d="M4 12h3" />
    <path d="M11 12h9" />
    <path d="M4 18h7" />
    <path d="M15 18h5" />
    <circle cx="15" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="13" cy="18" r="2" />
  `,
  mount: mountSettings,
};
