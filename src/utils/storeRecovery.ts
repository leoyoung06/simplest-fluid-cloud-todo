import type { AppStoreData, DailyFocusLog, ScheduleItem, TodoItem } from "../types.ts";
import { isDateYMD } from "./dateLogic.ts";

import { defaults, type Preferences, type Completion } from "../types.ts";

const categories = ["core", "habit", "urgent", "misc"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const color = (x: unknown) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
const bool = (v: unknown) => v === undefined || typeof v === "boolean";
function validOptions(v: Record<string, unknown>) {
  return bool(v.pinned) && bool(v.inbox) && bool(v.done) && bool(v.reminded) && bool(v.auto) &&
    (v.scheduleId === undefined || isCount(v.scheduleId)) &&
    (v.snooze === undefined || isCount(v.snooze)) &&
    (v.reminder === undefined || isCount(v.reminder)) &&
    (v.time === undefined || v.time === "" || typeof v.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time)) &&
    (v.repeat === undefined || ["单次", "每天", "工作日", "每周"].some(x => x === v.repeat)) &&
    (v.weekdays === undefined || Array.isArray(v.weekdays) && v.weekdays.every(n => isCount(n) && n < 7));
}

function preferences(value: unknown): Preferences | null {
  if (!isRecord(value)) return null;
  const s = { ...defaults, ...value };
  if (Object.entries(defaults).some(([key, val]) => typeof val !== typeof s[key as keyof Preferences])) return null;
  if (!color(s.accent) || !Array.isArray(s.categories) || s.categories.length !== 4 ||
    !s.categories.every((c, i) => isRecord(c) && c.id === categories[i] && color(c.color) && typeof c.name === "string" && c.name.length > 0 && c.name.length <= 4)) return null;
  const bounds = [[s.focus, 1, 180], [s.rest, 1, 60], [s.longRest, 1, 90], [s.longEvery, 0, 12],
  [s.delay, 100, 3000], [s.volume, 0, 100], [s.rollover, 0, 12], [s.opacity, 65, 100], [s.weeklyGoal, 1, 10080]];
  return bounds.every(([n, min, max]) => isCount(n) && n >= min && n <= max) ? s : null;
}

function isCompletion(h: unknown): h is Completion {
  return isRecord(h) && isCount(h.id) && isDateYMD(h.date) && typeof h.title === "string" && categories.some(c => c === h.cat);
}
function isTodo(value: unknown): value is TodoItem {
  return isRecord(value) && validOptions(value) &&
    isCount(value.id) && value.id > 0 &&
    typeof value.title === "string" &&
    typeof value.completed === "boolean" &&
    categories.some((cat) => cat === value.cat) &&
    typeof value.focused === "boolean" &&
    ["单次", "每天", "工作日", "每周"].some((rule) => rule === value.repeat) &&
    typeof value.carriedOver === "boolean";
}

function isSchedule(value: unknown): value is ScheduleItem {
  return isRecord(value) && validOptions(value) &&
    isCount(value.id) && value.id > 0 &&
    typeof value.title === "string" && value.title.length > 0 &&
    isDateYMD(value.date) &&
    categories.some((cat) => cat === value.cat) &&
    isCount(value.createdAt);
}

function isFocusLog(value: unknown): value is DailyFocusLog {
  if (!isRecord(value)) return false;
  const byCategory = value.byCategory;
  return (value.free === undefined || isCount(value.free)) && isDateYMD(value.date) && isCount(value.minutes) && isCount(value.sessions) &&
    isRecord(byCategory) && categories.every((cat) => isCount(byCategory[cat]));
}

export function parseStore(raw: string | null | undefined): AppStoreData | null {
  if (raw == null) return null;

  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { updatedAt = 0, skin, autoCycle, soundEnabled, showCompleted = false, lastLogicalDate, nextId, todos, focusLogs, schedules = [] } = value;
    const history = value.history ?? [];
    const settings = preferences(value.settings ?? {});
    if (!settings || !Array.isArray(history) || !history.every(isCompletion) || !isCount(updatedAt) ||
      (skin !== "dark-fluid" && skin !== "win11-glass" && skin !== "light-cloud") ||
      typeof autoCycle !== "boolean" || typeof soundEnabled !== "boolean" ||
      typeof showCompleted !== "boolean" ||
      !isDateYMD(lastLogicalDate) || !isCount(nextId) || nextId === 0 ||
      !Array.isArray(todos) || !todos.every(isTodo) ||
      !Array.isArray(schedules) || !schedules.every(isSchedule) ||
      !Array.isArray(focusLogs) || !focusLogs.every(isFocusLog)
    ) {
      return null;
    }

    const ids = [...todos, ...schedules].map((item) => item.id);
    if (new Set(ids).size !== ids.length || ids.some((id) => id >= nextId) ||
      new Set(focusLogs.map((log) => log.date)).size !== focusLogs.length
    ) {
      return null;
    }

    return { settings, history, updatedAt, skin, autoCycle, soundEnabled, showCompleted, lastLogicalDate, nextId, todos, focusLogs, schedules };
  } catch {
    return null;
  }
}

export function chooseStore(disk: AppStoreData | null, browser: AppStoreData | null): AppStoreData | null {
  if (disk === null || browser === null) return disk ?? browser;
  // Legacy browser writes happened before disk writes and could succeed on their own.
  return disk.updatedAt === 0 || browser.updatedAt > disk.updatedAt ? browser : disk;
}
