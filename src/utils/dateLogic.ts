import type { AppStoreData, CategoryId } from "../types";

export function getLogicalDate(date: Date = new Date()): Date {
  const logicalDate = new Date(date);
  if (logicalDate.getHours() < 4) {
    logicalDate.setDate(logicalDate.getDate() - 1);
  }
  return logicalDate;
}

export function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getLogicalDateString(date: Date = new Date()): string {
  return formatDateYMD(getLogicalDate(date));
}

export function getLogicalDayOfWeek(date: Date = new Date()): number {
  return getLogicalDate(date).getDay(); // 0=Sun .. 6=Sat
}

export function getIsoWeekDays(ymd: string): string[] {
  const dt = new Date(`${ymd}T00:00:00Z`);
  const dayNum = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() + 1 - dayNum);
  return Array.from({ length: 7 }, () => {
    const day = dt.toISOString().slice(0, 10);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return day;
  });
}

export function applyDailyRollover(data: AppStoreData, now: Date = new Date()): AppStoreData {
  const todayYMD = getLogicalDateString(now);
  if (data.lastLogicalDate === todayYMD) return data;

  const logicalDow = getLogicalDayOfWeek(now);
  const isLogicalWeekday = logicalDow >= 1 && logicalDow <= 5;
  const week = getIsoWeekDays(todayYMD);
  const crossedIsoWeek = data.lastLogicalDate < week[0] || data.lastLogicalDate > week[6];

  const rolledTodos = data.todos
    .filter((t) => !t.completed || t.repeat !== "单次")
    .map((t) => {
      if (t.completed) {
        const shouldReopen =
          t.repeat === "每天" ||
          (t.repeat === "工作日" && isLogicalWeekday) ||
          (t.repeat === "每周" && crossedIsoWeek);
        return shouldReopen ? { ...t, completed: false, carriedOver: false } : t;
      }
      return { ...t, carriedOver: true };
    });

  const hasTodayLog = data.focusLogs.some((l) => l.date === todayYMD);
  const focusLogs = hasTodayLog
    ? data.focusLogs
    : [
        ...data.focusLogs.slice(-30),
        {
          date: todayYMD,
          minutes: 0,
          sessions: 0,
          byCategory: { core: 0, habit: 0, urgent: 0, misc: 0 } as Record<CategoryId, number>,
        },
      ];

  return {
    ...data,
    lastLogicalDate: todayYMD,
    todos: rolledTodos,
    focusLogs,
  };
}

/**
 * Immutable focus-session logger (safe under React 18 StrictMode).
 */
export function recordFocusSessionImmutable(
  data: AppStoreData,
  minutes: number,
  catId: CategoryId,
  now: Date = new Date()
): AppStoreData {
  const todayYMD = getLogicalDateString(now);
  const exists = data.focusLogs.some((l) => l.date === todayYMD);
  const focusLogs = exists
    ? data.focusLogs.map((l) =>
        l.date === todayYMD
          ? {
              ...l,
              minutes: l.minutes + minutes,
              sessions: l.sessions + 1,
              byCategory: {
                ...l.byCategory,
                [catId]: (l.byCategory[catId] ?? 0) + minutes,
              },
            }
          : l
      )
    : [
        ...data.focusLogs.slice(-30),
        {
          date: todayYMD,
          minutes,
          sessions: 1,
          byCategory: {
            core: catId === "core" ? minutes : 0,
            habit: catId === "habit" ? minutes : 0,
            urgent: catId === "urgent" ? minutes : 0,
            misc: catId === "misc" ? minutes : 0,
          },
        },
      ];

  return {
    ...data,
    focusLogs,
  };
}
