import type { Tool } from "../../tools";
import { mountDailyReport } from "./controller";

export const dailyReportTool: Tool = {
  id: "daily-report",
  name: "日报",
  description: "按月填写实施记录日报，自动标记休息日，并导出 XLSX。",
  icon: `
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 7h8" />
    <path d="M8 11h8" />
    <path d="M8 15h5" />
  `,
  mount: mountDailyReport,
};
