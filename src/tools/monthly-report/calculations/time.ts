export interface ParsedTime {
  hour: number;
  minute: number;
}

// 对应 .NET TimeSpan.TryParseExact 的 "h:mm" / "hh:mm"：小时 0–23，分钟固定两位。
const TIME_PATTERN = /^(\d{1,2}):([0-5]\d)$/;

/** 严格解析 HH:mm；非法返回 null。 */
export function parseTime(text: string): ParsedTime | null {
  const match = TIME_PATTERN.exec(text.trim());
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  if (hour > 23) {
    return null;
  }

  return { hour, minute: Number(match[2]) };
}

/**
 * 输入过程中的轻量格式化：只保留数字和冒号，并在输入满 4 位数字时补冒号。
 * 不在这里做范围校验，避免用户还没输完就被判错。
 */
export function formatTimeInput(text: string): string {
  let value = text.replace(/[^\d:]/g, "");
  const parts = value.split(":");
  if (parts.length > 2) {
    value = `${parts[0]}:${parts.slice(1).join("")}`;
  }
  if (!value.includes(":") && value.length >= 4) {
    value = `${value.slice(0, 2)}:${value.slice(2, 4)}`;
  }
  return value.slice(0, 5);
}

/**
 * 失焦时规范化：接受 H:mm / HH:mm / 纯 4 位数字，统一为 HH:mm。
 * 范围非法时保留原文，交给现有校验逻辑标红并阻止导出。
 */
export function normalizeTimeInput(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return "";
  }

  const match = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
    return trimmed;
  }

  if (/^\d{4}$/.test(trimmed)) {
    const hour = Number(trimmed.slice(0, 2));
    const minute = Number(trimmed.slice(2, 4));
    if (hour <= 23 && minute <= 59) {
      return `${trimmed.slice(0, 2)}:${trimmed.slice(2, 4)}`;
    }
  }

  return trimmed;
}

/** 空串视为“未填写”，非空则必须可解析。 */
export function isValidTime(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length === 0 || parseTime(trimmed) !== null;
}

/**
 * 计算上班到下班经过的分钟数：下班早于上班按跨午夜 +24h；相等返回 0。
 * 任一时间缺失/非法返回 null。
 */
export function workMinutes(startText: string, endText: string): number | null {
  const start = parseTime(startText);
  const end = parseTime(endText);
  if (!start || !end) {
    return null;
  }

  const startMinutes = start.hour * 60 + start.minute;
  const endMinutes = end.hour * 60 + end.minute;
  let diff = endMinutes - startMinutes;
  if (diff < 0) {
    diff += 24 * 60;
  }
  return diff;
}
