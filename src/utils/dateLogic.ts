import type { AppStoreData, CategoryId, TodoItem, ScheduleItem, RepeatRule } from "../types";

export function getLogicalDate(date: Date = new Date(), hour = 4): Date {
  const logicalDate = new Date(date);
  if (logicalDate.getHours() < hour) {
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

export function getLogicalDateString(date: Date = new Date(), hour = 4): string {
  return formatDateYMD(getLogicalDate(date, hour));
}

export function getLogicalDayOfWeek(date: Date = new Date(), hour = 4): number {
  return getLogicalDate(date, hour).getDay(); // 0=Sun .. 6=Sat
}

export function isDateYMD(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Use UTC for date-only arithmetic so DST cannot change an interval by a day.
export function daysBetweenDates(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

export function addCalendarDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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

export const repeats: RepeatRule[] = ["单次", "每天", "工作日", "每周"];

export function addFromSchedule(s: AppStoreData, item: ScheduleItem): AppStoreData {
  if (item.done || s.todos.some(t => t.scheduleId === item.id)) return s;
  const todo: TodoItem = {
    id: s.nextId, title: item.title, cat: item.cat, scheduleId: item.id,
    completed: false, focused: false, carriedOver: false, pinned: item.pinned,
    repeat: item.repeat ?? "单次", weekdays: item.weekdays
  };
  return { ...s, nextId: s.nextId + 1, todos: [todo, ...s.todos] };
}

export function applyDailyRollover(data: AppStoreData, now = new Date()): AppStoreData {
  const today = getLogicalDateString(now, data.settings.rollover);
  const dow = getLogicalDayOfWeek(now, data.settings.rollover);
  let s = data;
  if (today > data.lastLogicalDate) {
    const monday = getIsoWeekDays(today)[0];
    const todos = data.todos.filter(t => !t.completed || t.repeat !== "单次").map(t => {
      if (!t.completed) return { ...t, carriedOver: true };
      const reopen = t.weekdays?.length ? t.weekdays.includes(dow)
        : t.repeat === "每天" || (t.repeat === "工作日" && dow > 0 && dow < 6)
        || (t.repeat === "每周" && data.lastLogicalDate < monday);
      return reopen ? { ...t, completed: false, carriedOver: false, scheduleId: undefined } : t;
    });
    s = { ...data, todos, lastLogicalDate: today };
  }
  for (const event of s.schedules) {
    if (event.date <= today && (event.auto ?? (s.settings.autoAdd && event.date === today)))
      s = addFromSchedule(s, event);
  }
  return s;
}

export function complete(s: AppStoreData, t: TodoItem): AppStoreData {
  const done = !t.completed;
  const history = [...s.history];
  if (done) history.push({ id: t.id, date: s.lastLogicalDate, title: t.title, cat: t.cat });
  else {
    const i = history.map(h => h.id).lastIndexOf(t.id);
    if (i >= 0) history.splice(i, 1);
  }
  return {
    ...s, history,
    todos: s.todos.map(x => x.id === t.id ? { ...x, completed: done } : x),
    schedules: s.schedules.map(x => x.id === t.scheduleId ? { ...x, done } : x)
  };
}

export function recordFocusSessionImmutable(s: AppStoreData, minutes: number, cat: CategoryId | null, now = new Date()): AppStoreData {
  const date = getLogicalDateString(now, s.settings.rollover);
  const prev = s.focusLogs.find(l => l.date === date) ?? {
    date, minutes: 0, sessions: 0, byCategory: { core: 0, habit: 0, urgent: 0, misc: 0 }, free: 0
  };
  const next = {
    ...prev, minutes: prev.minutes + minutes, sessions: prev.sessions + 1,
    free: (prev.free ?? 0) + (cat ? 0 : minutes),
    byCategory: cat ? { ...prev.byCategory, [cat]: prev.byCategory[cat] + minutes } : prev.byCategory
  };
  return { ...s, focusLogs: [...s.focusLogs.filter(l => l.date !== date), next] };
}

export function dueAt(item: ScheduleItem) {
  return item.time ? new Date(item.date + "T" + item.time + ":00").getTime() - (item.reminder ?? 0) * 60000 : Infinity;
}

export function duration(minutes: number) {
  return (minutes >= 60 ? Math.floor(minutes / 60) + "小时" : "") +
    (minutes % 60 || minutes === 0 ? minutes % 60 + "分" : "");
}

export const weekNames = "日一二三四五六";
export function recognize(raw: string, today: string) {
  let title = raw.trim(), date = "", time = "", repeat: RepeatRule = "单次", weekdays: number[] | undefined;
  const dow = new Date(today + "T12:00").getDay();
  const when = title.match(/^(今天|明天|后天|([一二两三四五六七八九十]|\d{1,3})天后|(下周|每周|周|星期)([一二三四五六日天])|每天|工作日)/);
  if (when) {
    if (when[3]) {
      const target = weekNames.indexOf(when[4].replace("天", "日"));
      if (when[3] === "每周") { repeat = "每周"; weekdays = [target]; }
      const offset = when[3] === "下周" ? 7 - (dow + 6) % 7 + (target + 6) % 7 : (target - dow + 7) % 7;
      date = addCalendarDays(today, offset);
    } else if (when[2]) date = addCalendarDays(today, Number(when[2]) || "零一二三四五六七八九十".indexOf(when[2].replace("两", "二")));
    else if (when[1] === "每天" || when[1] === "工作日") repeat = when[1];
    else date = addCalendarDays(today, ["今天", "明天", "后天"].indexOf(when[1]));
    title = title.slice(when[0].length).trim();
  }
  const tm = title.match(/^(早上|上午|中午|下午|晚上)?(\d{1,2}|十[一二]?|[一二三四五六七八九])(?:[:：](\d\d)|点(半|\d{1,2}分?)?)/);
  if (tm && repeat === "单次") {
    let hour = Number(tm[2]);
    if (Number.isNaN(hour)) hour = tm[2].startsWith("十") ? 10 + ("零一二".indexOf(tm[2][1] ?? "零")) : "零一二三四五六七八九".indexOf(tm[2]);
    if (["下午", "晚上", "中午"].includes(tm[1]) && hour < 12) hour += 12;
    const min = tm[4] === "半" ? 30 : parseInt(tm[3] ?? tm[4] ?? "0");
    if (hour < 24 && min < 60) {
      time = String(hour).padStart(2, "0") + ":" + String(min).padStart(2, "0");
      date ||= today;
      title = title.slice(tm[0].length).trim();
    }
  }
  if (repeat === "每天") title = title.replace(/^(早上|晚上)(?!\d)/, "");
  return { title, date, time, repeat, weekdays, matched: !!title && title !== raw.trim() };
}
