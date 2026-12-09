import type { Tool } from "../../tools";
import { mountWeeklyReport } from "./controller";

export const weeklyReportTool: Tool = {
  id: "weekly-report",
  name: "周报",
  description: "按 ISO 周填写工作总结与下周计划，并导出 XLSX。",
  icon: `
    <rect x="3" y="4" width="18" height="17" rx="2" />
    <path d="M8 2v4" />
    <path d="M16 2v4" />
    <path d="M3 9h18" />
    <path d="M8 13h2" />
    <path d="M14 13h2" />
    <path d="M8 17h2" />
    <path d="M14 17h2" />
  `,
  mount: mountWeeklyReport,
};
