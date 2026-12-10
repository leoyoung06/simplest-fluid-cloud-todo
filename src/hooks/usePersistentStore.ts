import { useEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AppStoreData, CategoryId } from "../types";

export function getLogicalDateString(date = new Date()): string {
  // 04:00 AM rollover boundary (night-owl friendly)
  const shifted = new Date(date.getTime() - 4 * 60 * 60 * 1000);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, "0");
  const d = String(shifted.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createDefaultStore(): AppStoreData {
  const today = getLogicalDateString();
  return {
    skin: "dark-fluid",
    autoCycle: true,
    soundEnabled: true,
    lastLogicalDate: today,
    nextId: 4,
    todos: [
      { id: 1, title: "完成今日核心任务", completed: false, cat: "core", focused: true, repeat: "单次", carriedOver: false },
      { id: 2, title: "整理笔记与明日计划", completed: false, cat: "habit", focused: false, repeat: "每天", carriedOver: false },
      { id: 3, title: "处理紧急截止事项", completed: false, cat: "urgent", focused: false, repeat: "单次", carriedOver: false },
    ],
    focusLogs: [
      {
        date: today,
        minutes: 0,
        sessions: 0,
        byCategory: { core: 0, habit: 0, urgent: 0, misc: 0 },
      },
    ],
  };
}

function applyDailyRollover(data: AppStoreData): AppStoreData {
  const today = getLogicalDateString();
  if (data.lastLogicalDate === today) return data;

  const dayOfWeek = new Date().getDay(); // 0 = Sun .. 6 = Sat
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;

  const rolledTodos = data.todos
    .filter((t) => !t.completed || t.repeat !== "单次")
    .map((t) => {
      if (t.completed) {
        const shouldReset =
          t.repeat === "每天" ||
          (t.repeat === "工作日" && isWeekday) ||
          t.repeat === "每周";
        return shouldReset ? { ...t, completed: false, carriedOver: false } : t;
      }
      return { ...t, carriedOver: true };
    });

  const hasTodayLog = data.focusLogs.some((l) => l.date === today);
  const focusLogs = hasTodayLog
    ? data.focusLogs
    : [
        ...data.focusLogs.slice(-30),
        {
          date: today,
          minutes: 0,
          sessions: 0,
          byCategory: { core: 0, habit: 0, urgent: 0, misc: 0 } as Record<CategoryId, number>,
        },
      ];

  return {
    ...data,
    lastLogicalDate: today,
    todos: rolledTodos,
    focusLogs,
  };
}

export function usePersistentStore() {
  const [store, setStore] = useState<AppStoreData>(createDefaultStore);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await invoke<string | null>("load_store");
        if (raw && mounted) {
          const parsed = JSON.parse(raw) as AppStoreData;
          setStore(applyDailyRollover(parsed));
        }
      } catch {
        try {
          const fallback = localStorage.getItem("fluid_cloud_store_v1");
          if (fallback && mounted) {
            setStore(applyDailyRollover(JSON.parse(fallback) as AppStoreData));
          }
        } catch {
          // ignore
        }
      } finally {
        if (mounted) setLoaded(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const updateStore = useCallback((updater: (prev: AppStoreData) => AppStoreData) => {
    setStore((prev) => {
      const next = updater(prev);
      const serialized = JSON.stringify(next);
      invoke("save_store", { payload: serialized }).catch(() => {
        try {
          localStorage.setItem("fluid_cloud_store_v1", serialized);
        } catch {
          // ignore
        }
      });
      return next;
    });
  }, []);

  // Periodic check for 04:00 AM rollover while app stays open
  useEffect(() => {
    const timer = setInterval(() => {
      const today = getLogicalDateString();
      setStore((prev) => (prev.lastLogicalDate !== today ? applyDailyRollover(prev) : prev));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  return { store, updateStore, loaded };
}
