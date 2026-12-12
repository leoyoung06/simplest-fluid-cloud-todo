export type SkinId = "dark-fluid" | "win11-glass" | "light-cloud";
export type CloudState = "slit" | "peeking" | "break-popout" | "expanded";
export type CategoryId = "core" | "habit" | "urgent" | "misc";
export type RepeatRule = "单次" | "每天" | "工作日" | "每周";
export type PomoMode = "focus" | "break";

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  color: string;
}

export interface TodoItem {
  pinned?: boolean;
  inbox?: boolean;
  weekdays?: number[];
  scheduleId?: number;
  id: number;
  title: string;
  completed: boolean;
  cat: CategoryId;
  focused: boolean;
  repeat: RepeatRule;
  carriedOver: boolean;
}

export interface ScheduleItem {
  time?: string;
  reminder?: number;
  reminded?: boolean;
  snooze?: number;
  auto?: boolean;
  done?: boolean;
  repeat?: RepeatRule;
  weekdays?: number[];
  pinned?: boolean;
  id: number;
  title: string;
  date: string; // YYYY-MM-DD
  cat: CategoryId;
  createdAt: number;
}

export interface DailyFocusLog {
  free?: number;
  date: string; // YYYY-MM-DD (logical day starting at 04:00)
  minutes: number;
  sessions: number;
  byCategory: Record<CategoryId, number>;
}

export interface AppStoreData {
  settings: Preferences;
  history: Completion[];
  updatedAt: number; // epoch ms for backup reconciliation
  skin: SkinId;
  autoCycle: boolean;
  soundEnabled: boolean;
  showCompleted: boolean;
  lastLogicalDate: string;
  nextId: number;
  todos: TodoItem[];
  schedules: ScheduleItem[];
  focusLogs: DailyFocusLog[];
}

export interface Completion {
  id: number;
  date: string;
  cat: CategoryId;
  title: string;
}

export const defaults = {
  followSystem: false, accent: "#397beb", opacity: 94, motion: true,
  preview: true, delay: 350, monitor: "", avoidFullscreen: true,
  focus: 25, rest: 5, longRest: 15, longEvery: 4, volume: 45,
  muteFullscreen: true, pauseOnLock: true, popout: true,
  rollover: 4, autoAdd: false, weeklyGoal: 600, smartDates: true,
  categories: [
    { id: "core", name: "核心", color: "#3982ef" },
    { id: "habit", name: "日常", color: "#10ac83" },
    { id: "urgent", name: "紧急", color: "#ec9826" },
    { id: "misc", name: "杂项", color: "#94a3b8" },
  ] as CategoryMeta[],
};
export type Preferences = typeof defaults;
