import { useEffect, useState, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AppStoreData } from "../types";
import { applyDailyRollover, getLogicalDateString } from "../utils/dateLogic";
import { chooseStore, parseStore } from "../utils/storeRecovery";

import { defaults } from "../types";

const BACKUP_KEY = "fluid_cloud_store_v1";
const LEGACY_BACKUP_KEY = `${BACKUP_KEY}_legacy`;

interface DiskStore {
  payload: string;
  needsRepair: boolean;
}

function createDefaultStore(): AppStoreData {
  const today = getLogicalDateString();
  return {
    settings: defaults, history: [], updatedAt: 0, // 0 so any real saved store wins on reconciliation
    skin: "dark-fluid",
    autoCycle: true,
    soundEnabled: true,
    showCompleted: false,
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
    schedules: [],
  };
}

function readBackup(): string | null {
  try {
    return localStorage.getItem(BACKUP_KEY);
  } catch {
    return null;
  }
}

function writeBackup(key: string, serialized: string): boolean {
  try {
    localStorage.setItem(key, serialized);
    return true;
  } catch {
    return false;
  }
}

function stamp(store: AppStoreData, previous: AppStoreData, now: Date): AppStoreData {
  return { ...store, updatedAt: Math.max(now.getTime(), previous.updatedAt + 1) };
}

export function usePersistentStore() {
  const [store, setStore] = useState<AppStoreData>(createDefaultStore);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  const initialDiskSnapshot = useRef<AppStoreData | null>(null);
  const lastPersisted = useRef<AppStoreData | null>(null);
  const pendingSave = useRef(Promise.resolve());
  const canReplaceBrowserBackup = useRef(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      let disk: DiskStore | null = null;
      try {
        disk = await invoke<DiskStore | null>("load_store");
      } catch {
        // disk unavailable or previewing in browser
      }

      if (!mounted) return;
      const diskData = parseStore(disk?.payload);
      const browserRaw = readBackup();
      const browserData = parseStore(browserRaw);
      const chosen = chooseStore(diskData, browserData);

      if (chosen) {
        if (browserRaw !== null && browserData?.updatedAt === 0 && diskData &&
          JSON.stringify(browserData) !== JSON.stringify(diskData)) {
          canReplaceBrowserBackup.current = writeBackup(LEGACY_BACKUP_KEY, browserRaw);
        }

        const now = new Date();
        const rolled = applyDailyRollover(chosen, now);
        const hydrated = rolled !== chosen || chosen.updatedAt === 0 ? stamp(rolled, chosen, now) : chosen;
        if (hydrated === diskData && !disk?.needsRepair) initialDiskSnapshot.current = hydrated;
        setStore(hydrated);
      } else {
        setStore(createDefaultStore());
      }
      loadedRef.current = true;
      setLoaded(true);
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const updateStore = useCallback((updater: (prev: AppStoreData, now: Date) => AppStoreData) => {
    if (!loadedRef.current) return;
    const now = new Date();
    setStore((prev) => {
      const next = applyDailyRollover(updater(applyDailyRollover(prev, now), now), now);
      return next === prev ? prev : stamp(next, prev, now);
    });
  }, []);

  useEffect(() => {
    if (!loaded || store.updatedAt === 0 || lastPersisted.current === store) return;
    lastPersisted.current = store;
    const payload = JSON.stringify(store);
    const localOk = !canReplaceBrowserBackup.current || writeBackup(BACKUP_KEY, payload);
    if (!localOk) setError("本地备份写入失败，请导出备份");
    if (initialDiskSnapshot.current !== store) {
      pendingSave.current = pendingSave.current
        .then(() => invoke<void>("save_store", { payload }))
        .then(() => { if (localOk) setError(""); })
        .catch(() => { if ("__TAURI_INTERNALS__" in window) setError("磁盘保存失败，请导出备份"); });
    }
  }, [loaded, store]);

  // Check at the start of each minute, including 04:00, and after regaining focus.
  useEffect(() => {
    let timer: number;
    const check = () => updateStore((prev) => prev);
    const scheduleCheck = () => {
      timer = window.setTimeout(() => {
        check();
        scheduleCheck();
      }, 60_000 - (Date.now() % 60_000));
    };
    scheduleCheck();
    window.addEventListener("focus", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
    };
  }, [updateStore]);

  return { store, updateStore, loaded, error };
}
