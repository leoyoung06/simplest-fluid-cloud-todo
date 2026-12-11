import type { AppStoreData, DailyFocusLog, TodoItem } from "../types";

const categories = ["core", "habit", "urgent", "misc"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isTodo(value: unknown): value is TodoItem {
  return isRecord(value) &&
    isCount(value.id) && value.id > 0 &&
    typeof value.title === "string" &&
    typeof value.completed === "boolean" &&
    categories.some((cat) => cat === value.cat) &&
    typeof value.focused === "boolean" &&
    ["单次", "每天", "工作日", "每周"].some((rule) => rule === value.repeat) &&
    typeof value.carriedOver === "boolean";
}

function isFocusLog(value: unknown): value is DailyFocusLog {
  if (!isRecord(value)) return false;
  const byCategory = value.byCategory;
  return isDate(value.date) && isCount(value.minutes) && isCount(value.sessions) &&
    isRecord(byCategory) && categories.every((cat) => isCount(byCategory[cat]));
}

export function parseStore(raw: string | null | undefined): AppStoreData | null {
  if (raw == null) return null;

  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { updatedAt = 0, skin, autoCycle, soundEnabled, lastLogicalDate, nextId, todos, focusLogs } = value;
    if (!isCount(updatedAt) ||
      (skin !== "dark-fluid" && skin !== "win11-glass" && skin !== "light-cloud") ||
      typeof autoCycle !== "boolean" || typeof soundEnabled !== "boolean" ||
      !isDate(lastLogicalDate) || !isCount(nextId) || nextId === 0 ||
      !Array.isArray(todos) || !todos.every(isTodo) ||
      !Array.isArray(focusLogs) || !focusLogs.every(isFocusLog)
    ) {
      return null;
    }

    const todoIds = new Set(todos.map((todo) => todo.id));
    if (todoIds.size !== todos.length || todos.some((todo) => todo.id >= nextId) ||
      new Set(focusLogs.map((log) => log.date)).size !== focusLogs.length
    ) {
      return null;
    }

    return { ...value, updatedAt, skin, autoCycle, soundEnabled, lastLogicalDate, nextId, todos, focusLogs };
  } catch {
    return null;
  }
}

export function chooseStore(disk: AppStoreData | null, browser: AppStoreData | null): AppStoreData | null {
  if (disk === null || browser === null) return disk ?? browser;
  // Legacy browser writes happened before disk writes and could succeed on their own.
  return disk.updatedAt === 0 || browser.updatedAt > disk.updatedAt ? browser : disk;
}
