export type SkinId = "dark-fluid" | "win11-glass" | "light-cloud";
export type CloudState = "slit" | "break-popout" | "expanded";
export type CategoryId = "core" | "habit" | "urgent" | "misc";
export type RepeatRule = "单次" | "每天" | "工作日" | "每周";
export type PomoMode = "focus" | "break";

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  color: string;
}

export interface TodoItem {
  id: number;
  title: string;
  completed: boolean;
  cat: CategoryId;
  focused: boolean;
  repeat: RepeatRule;
  carriedOver: boolean;
}

export interface DailyFocusLog {
  date: string; // YYYY-MM-DD (logical day starting at 04:00)
  minutes: number;
  sessions: number;
  byCategory: Record<CategoryId, number>;
}

export interface AppStoreData {
  updatedAt: number; // epoch ms for backup reconciliation
  skin: SkinId;
  autoCycle: boolean;
  soundEnabled: boolean;
  lastLogicalDate: string;
  nextId: number;
  todos: TodoItem[];
  focusLogs: DailyFocusLog[];
}
