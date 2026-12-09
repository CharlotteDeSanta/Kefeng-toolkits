import { dailyReportTool } from "./tools/daily-report";
import { monthlyReportTool } from "./tools/monthly-report";
import { reimbursementTool } from "./tools/reimbursement";
import { settingsTool } from "./tools/settings";
import { weeklyReportTool } from "./tools/weekly-report";

export interface ToolHandle {
  dispose(): void;
}

export interface Tool {
  /** 唯一标识，后续可作为工具页面的路由键。 */
  id: string;
  /** 显示在侧边栏与页面标题中的名称。 */
  name: string;
  /** 显示在页面标题下方的简要说明。 */
  description: string;
  /** 24x24 线性图标的内部 SVG 标记。 */
  icon: string;
  /** 有实现的工具提供 mount；未实现时显示占位页。 */
  mount?: (container: HTMLElement) => ToolHandle;
}

export const DEFAULT_TOOL_ID = "monthly-report";

export const tools: Tool[] = [
  monthlyReportTool,
  dailyReportTool,
  weeklyReportTool,
  reimbursementTool,
  settingsTool,
];
