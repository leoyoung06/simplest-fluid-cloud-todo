import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  BarChart3,
  Check,
  Minus,
  Palette,
  Pin,
  Play,
  Pause,
  Plus,
  RotateCcw,
  Target,
  X,
} from "lucide-react";
import { usePersistentStore } from "./hooks/usePersistentStore";
import {
  getIsoWeekDays,
  getLogicalDateString,
  recordFocusSessionImmutable,
} from "./utils/dateLogic";
import type { CategoryId, CategoryMeta, CloudState, PomoMode, RepeatRule, SkinId } from "./types";

const CATEGORIES: CategoryMeta[] = [
  { id: "core", name: "核心", color: "#3b82f6" },
  { id: "habit", name: "日常", color: "#10b981" },
  { id: "urgent", name: "紧急", color: "#f59e0b" },
  { id: "misc", name: "杂项", color: "#94a3b8" },
];

const REPEATS: RepeatRule[] = ["单次", "每天", "工作日", "每周"];
const SKINS: SkinId[] = ["dark-fluid", "win11-glass", "light-cloud"];
const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playChime(enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.12);
    osc.frequency.setValueAtTime(783.99, now + 0.24);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.54);
  } catch {
    // ignore audio block
  }
}

export default function App() {
  const { store, updateStore, loaded } = usePersistentStore();

  const [cloudState, setCloudState] = useState<CloudState>("slit");
  const [isPinned, setIsPinned] = useState(false);
  const [isInputLocked, setIsInputLocked] = useState(false);
  const [isFullscreenHidden, setIsFullscreenHidden] = useState(false);
  const [focusRequested, setFocusRequested] = useState(false);
  const [activeSubView, setActiveSubView] = useState<"todo" | "report">("todo");
  const [activeCat, setActiveCat] = useState<"all" | CategoryId>("all");

  const [newTitle, setNewTitle] = useState("");
  const [newCatIdx, setNewCatIdx] = useState(0);
  const [newRepeatIdx, setNewRepeatIdx] = useState(0);

  // Timestamp-based Pomodoro state (drift-free & StrictMode-safe)
  const [pomoMode, setPomoMode] = useState<PomoMode>("focus");
  const [totalSec, setTotalSec] = useState(FOCUS_SECONDS);
  const [remainingSec, setRemainingSec] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);
  const endAtRef = useRef<number | null>(null);
  const handledEndAtRef = useRef<number | null>(null);

  const cloudRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverExpandRef = useRef<number | null>(null);
  const hoverCollapseRef = useRef<number | null>(null);

  const focusedTodo = useMemo(
    () =>
      store.todos.find((t) => t.focused && !t.completed) ??
      store.todos.find((t) => !t.completed) ??
      null,
    [store.todos]
  );

  const focusCat = CATEGORIES.find((c) => c.id === (focusedTodo?.cat ?? "core")) ?? CATEGORIES[0];
  const isBreakActive = pomoMode === "break" && (running || remainingSec < totalSec);

  // Pre-expand hitbox immediately on expand; sync exact rect via ResizeObserver
  useEffect(() => {
    if (isFullscreenHidden) {
      invoke("update_cloud_hitbox", { x: 0, y: 0, width: 0, height: 0 }).catch(() => {});
      return;
    }

    const pushCurrentRect = () => {
      if (!cloudRef.current) return;
      const r = cloudRef.current.getBoundingClientRect();
      const pad = cloudState === "slit" ? 12 : 6;
      invoke("update_cloud_hitbox", {
        x: Math.max(0, Math.round(r.left - pad)),
        y: Math.max(0, Math.round(r.top - pad)),
        width: Math.round(r.width + pad * 2),
        height: Math.round(r.height + pad * 2),
      }).catch(() => {});
    };

    if (cloudState === "expanded") {
      // Pre-allocate full expanded hitbox immediately so fast downward mouse movement never triggers click-through race
      invoke("update_cloud_hitbox", { x: 18, y: 4, width: 404, height: 590 }).catch(() => {});
    }

    const ro = new ResizeObserver(pushCurrentRect);
    if (cloudRef.current) ro.observe(cloudRef.current);
    const settleId = window.setTimeout(pushCurrentRect, 450);

    return () => {
      ro.disconnect();
      window.clearTimeout(settleId);
    };
  }, [cloudState, activeSubView, store.todos.length, isFullscreenHidden]);

  useEffect(() => {
    let active = true;
    let receivedFullscreenChange = false;
    const fullscreenListener = listen<boolean>("fullscreen-changed", (event) => {
      if (!active) return;
      receivedFullscreenChange = true;
      setIsFullscreenHidden(event.payload);
    });
    fullscreenListener.then(async () => {
      if (!active) return;
      const hidden = await invoke<boolean>("is_fullscreen_hidden");
      if (active && !receivedFullscreenChange) setIsFullscreenHidden(hidden);
    }).catch(() => {});

    const openRequested = async () => {
      if (!active) return;
      try {
        if (!(await invoke<boolean>("take_open_request")) || !active) return;
        if (hoverExpandRef.current !== null) window.clearTimeout(hoverExpandRef.current);
        if (hoverCollapseRef.current !== null) window.clearTimeout(hoverCollapseRef.current);
        setCloudState("expanded");
        setActiveSubView("todo");
        setIsInputLocked(true);
        setFocusRequested(true);
      } catch {
        // The native window is unavailable in browser previews.
      }
    };
    const openListener = listen("open-cloud", openRequested);
    openListener.then(openRequested).catch(() => {});

    return () => {
      active = false;
      fullscreenListener.then((unlisten) => unlisten()).catch(() => {});
      openListener.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!focusRequested || !loaded || isFullscreenHidden || !inputRef.current) return;
    inputRef.current.focus();
    setFocusRequested(false);
  }, [focusRequested, loaded, isFullscreenHidden, cloudState, activeSubView]);

  // Drift-free timestamp Pomodoro loop (no side effects inside state updaters)
  useEffect(() => {
    if (!running || endAtRef.current === null) return;

    const tick = () => {
      const targetEnd = endAtRef.current;
      if (targetEnd === null) return;

      const left = Math.max(0, Math.ceil((targetEnd - Date.now()) / 1000));
      setRemainingSec(left);

      if (left === 0 && handledEndAtRef.current !== targetEnd) {
        handledEndAtRef.current = targetEnd;
        playChime(store.soundEnabled);

        if (pomoMode === "focus") {
          const catId = focusedTodo?.cat ?? "core";
          updateStore((prev, now) => recordFocusSessionImmutable(prev, 25, catId, now));

          const nextTotal = BREAK_SECONDS;
          setPomoMode("break");
          setTotalSec(nextTotal);
          setRemainingSec(nextTotal);
          setCloudState((curr) => (curr === "expanded" ? "expanded" : "break-popout"));

          if (store.autoCycle) {
            endAtRef.current = Date.now() + nextTotal * 1000;
          } else {
            endAtRef.current = null;
            setRunning(false);
          }
        } else {
          const nextTotal = FOCUS_SECONDS;
          setPomoMode("focus");
          setTotalSec(nextTotal);
          setRemainingSec(nextTotal);

          if (!isPinned && !isInputLocked) {
            setCloudState("slit");
          }

          if (store.autoCycle) {
            endAtRef.current = Date.now() + nextTotal * 1000;
          } else {
            endAtRef.current = null;
            setRunning(false);
          }
        }
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, pomoMode, store.autoCycle, store.soundEnabled, focusedTodo?.cat, isPinned, isInputLocked, updateStore]);

  const togglePomodoro = () => {
    if (running) {
      endAtRef.current = null;
      setRunning(false);
    } else {
      const sec = remainingSec > 0 ? remainingSec : totalSec;
      endAtRef.current = Date.now() + sec * 1000;
      handledEndAtRef.current = null;
      setRunning(true);
    }
  };

  const resetPomodoro = () => {
    endAtRef.current = null;
    handledEndAtRef.current = null;
    setRunning(false);
    const sec = pomoMode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS;
    setTotalSec(sec);
    setRemainingSec(sec);
  };

  const handleMouseEnter = () => {
    if (hoverCollapseRef.current) window.clearTimeout(hoverCollapseRef.current);
    if (cloudState === "expanded") return;
    hoverExpandRef.current = window.setTimeout(() => {
      setCloudState("expanded");
    }, 200);
  };

  const handleMouseLeave = () => {
    if (hoverExpandRef.current) window.clearTimeout(hoverExpandRef.current);
    if (cloudState !== "expanded" || isPinned || isInputLocked) return;
    hoverCollapseRef.current = window.setTimeout(() => {
      setCloudState(isBreakActive ? "break-popout" : "slit");
    }, 350);
  };

  // P1 Fix: Activate Win32 window BEFORE focusing input on mousedown
  const handleInputMouseDown = async () => {
    setIsInputLocked(true);
    try {
      await invoke("set_input_focusable", { focusable: true });
    } catch {
      // browser preview fallback
    }
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleInputBlur = () => {
    setIsInputLocked(false);
    invoke("set_input_focusable", { focusable: false }).catch(() => {});
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    const title = newTitle.trim();
    if (!title) return;
    updateStore((s) => ({
      ...s,
      nextId: s.nextId + 1,
      todos: [
        {
          id: s.nextId,
          title,
          completed: false,
          cat: CATEGORIES[newCatIdx].id,
          focused: false,
          repeat: REPEATS[newRepeatIdx],
          carriedOver: false,
        },
        ...s.todos,
      ],
    }));
    setNewTitle("");
  };

  const pct = totalSec > 0 ? Math.min(100, Math.max(0, ((totalSec - remainingSec) / totalSec) * 100)) : 0;
  const doneCount = store.todos.filter((t) => t.completed).length;
  const todoPct = store.todos.length > 0 ? Math.max(12, Math.round((doneCount / store.todos.length) * 100)) : 100;

  const reportDay = getLogicalDateString();
  const weeklyDays = useMemo(() => {
    const labels = ["一", "二", "三", "四", "五", "六", "日"];
    const logs = new Map(store.focusLogs.map((log) => [log.date, log]));
    return getIsoWeekDays(reportDay).map((day, index) => {
      const log = logs.get(day);
      return {
        key: day,
        label: labels[index],
        minutes: log?.minutes ?? 0,
        sessions: log?.sessions ?? 0,
        isToday: day === reportDay,
      };
    });
  }, [reportDay, store.focusLogs]);

  const weeklyTotalMin = weeklyDays.reduce((acc, d) => acc + d.minutes, 0);
  const weeklyTotalSessions = weeklyDays.reduce((acc, d) => acc + d.sessions, 0);
  const maxDayMin = Math.max(120, ...weeklyDays.map((d) => d.minutes));

  if (isFullscreenHidden) {
    return null;
  }

  return (
    <div className="w-full h-full flex justify-center items-start pt-[8px] pointer-events-none">
      <div
        ref={cloudRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`fluid-cloud pointer-events-auto state-${cloudState} theme-${store.skin}`}
      >
        {/* STATE 1: MINIMAL SLIT */}
        {cloudState === "slit" && (
          <div
            onClick={() => setCloudState("expanded")}
            className="h-[10px] w-full px-2 flex items-center justify-center"
          >
            <div className="w-full h-[3px] rounded-full overflow-hidden" style={{ background: "var(--surface-soft)" }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${pomoMode === "focus" && running ? Math.max(8, pct) : todoPct}%`,
                  backgroundColor: focusCat.color,
                }}
              />
            </div>
          </div>
        )}

        {/* STATE 2: BREAK POPOUT */}
        {cloudState === "break-popout" && (
          <div
            onClick={() => setCloudState("expanded")}
            className="relative h-[50px] px-3.5 flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 dot-breathing bg-emerald-500" />
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold leading-tight truncate">专注完成 · 休息一下</div>
                <div className="text-[10.5px] leading-tight truncate" style={{ color: "var(--subtext)" }}>
                  休息结束后自动收缩为微缝
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="mono text-[13px] font-semibold px-2 py-0.5 rounded-full text-emerald-400" style={{ background: "var(--surface-soft)" }}>
                {formatClock(remainingSec)}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPomoMode("focus");
                  setTotalSec(FOCUS_SECONDS);
                  setRemainingSec(FOCUS_SECONDS);
                  endAtRef.current = store.autoCycle ? Date.now() + FOCUS_SECONDS * 1000 : null;
                  setRunning(store.autoCycle);
                  setCloudState("slit");
                }}
                className="text-[11px] px-2.5 py-1 rounded-full font-medium"
                style={{ background: "var(--surface-hover)" }}
              >
                跳过
              </button>
            </div>
          </div>
        )}

        {/* STATE 3: EXPANDED */}
        {cloudState === "expanded" && (
          <div className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold">
                  {activeSubView === "todo" ? "今日待办" : "专注周报"}
                </span>
                {activeSubView === "todo" && (
                  <span className="mono text-[11px] px-2 py-0.5 rounded-full" style={{ background: "var(--surface-soft)", color: "var(--subtext)" }}>
                    {doneCount} / {store.todos.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveSubView((v) => (v === "todo" ? "report" : "todo"))}
                  className="h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1"
                  style={{
                    background: activeSubView === "report" ? "#3b82f6" : "var(--surface-soft)",
                    color: activeSubView === "report" ? "#ffffff" : "inherit",
                  }}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>{activeSubView === "report" ? "返回" : "周报"}</span>
                </button>
                <button
                  type="button"
                  disabled={!loaded}
                  onClick={() => {
                    const nextSkin = SKINS[(SKINS.indexOf(store.skin) + 1) % SKINS.length];
                    updateStore((s) => ({ ...s, skin: nextSkin }));
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center"
                  style={{ background: "var(--surface-soft)" }}
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPinned((p) => !p)}
                  className="w-7 h-7 rounded-full flex items-center justify-center"
                  style={{
                    background: isPinned ? "#3b82f6" : "var(--surface-soft)",
                    color: isPinned ? "#ffffff" : "inherit",
                  }}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPinned(false);
                    setCloudState("slit");
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center"
                  style={{ background: "var(--surface-soft)" }}
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {activeSubView === "todo" ? (
              <>
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: "var(--surface-soft)", border: "1px solid var(--divider)" }}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${running ? "dot-breathing" : ""}`} style={{ backgroundColor: pomoMode === "focus" ? focusCat.color : "#10b981" }} />
                      <span className="text-[13px] font-medium truncate">
                        {focusedTodo ? focusedTodo.title : "今日待办已全部清空"}
                      </span>
                    </div>
                    <span className="mono text-[18px] font-semibold">{formatClock(remainingSec)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!loaded}
                      onClick={() => updateStore((s) => ({ ...s, autoCycle: !s.autoCycle }))}
                      className="text-[10.5px] px-2 py-0.5 rounded-full flex items-center gap-1.5"
                      style={{ background: "var(--surface-hover)" }}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${store.autoCycle ? "bg-emerald-400" : "bg-slate-400"}`} />
                      <span>{store.autoCycle ? "自动循环：专注 ↔ 休息" : "自动循环：已关闭"}</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={resetPomodoro}
                        className="w-7 h-7 rounded-full flex items-center justify-center"
                        style={{ background: "var(--surface-hover)" }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={togglePomodoro}
                        className="h-7 px-3 rounded-full text-[12px] font-medium bg-blue-500 hover:bg-blue-600 text-white flex items-center gap-1"
                      >
                        {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                        <span>{running ? "暂停" : "开始"}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setActiveCat("all")}
                    className="text-[11px] px-2.5 py-1 rounded-full"
                    style={{
                      background: activeCat === "all" ? "var(--chip-active-bg)" : "var(--surface-soft)",
                      color: activeCat === "all" ? "var(--chip-active-text)" : "var(--subtext)",
                    }}
                  >
                    全部
                  </button>
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveCat(c.id)}
                      className="text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1.5"
                      style={{
                        background: activeCat === c.id ? "var(--chip-active-bg)" : "var(--surface-soft)",
                        color: activeCat === c.id ? "var(--chip-active-text)" : "var(--subtext)",
                      }}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>

                <div className="todo-scroll flex flex-col gap-1">
                  {!loaded ? (
                    <div className="py-5 text-center text-[12px]" style={{ color: "var(--subtext)" }}>
                      正在读取本地待办…
                    </div>
                  ) : (
                    store.todos
                      .filter((t) => activeCat === "all" || t.cat === activeCat)
                      .map((todo) => {
                        const cat = CATEGORIES.find((c) => c.id === todo.cat) ?? CATEGORIES[0];
                        return (
                          <div key={todo.id} className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateStore((s) => ({
                                    ...s,
                                    todos: s.todos.map((x) => (x.id === todo.id ? { ...x, completed: !x.completed } : x)),
                                  }))
                                }
                                className="w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0"
                                style={{
                                  border: `1.5px solid ${cat.color}`,
                                  background: todo.completed ? cat.color : "transparent",
                                }}
                              >
                                {todo.completed && <Check className="w-3 h-3 text-white" />}
                              </button>
                              <span className={`text-[12.5px] truncate ${todo.completed ? "line-through opacity-50" : ""}`}>
                                {todo.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              {!todo.completed && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateStore((s) => ({
                                      ...s,
                                      todos: s.todos.map((x) => ({ ...x, focused: x.id === todo.id })),
                                    }))
                                  }
                                  className="w-6 h-6 rounded-full flex items-center justify-center"
                                  style={{ background: "var(--surface-hover)" }}
                                >
                                  <Target className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  updateStore((s) => ({
                                    ...s,
                                    todos: s.todos.filter((x) => x.id !== todo.id),
                                  }))
                                }
                                className="w-6 h-6 rounded-full flex items-center justify-center"
                                style={{ background: "var(--surface-hover)" }}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>

                <form
                  onSubmit={handleAddTodo}
                  onMouseDown={handleInputMouseDown}
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5"
                  style={{ background: "var(--input-bg)", border: "1px solid var(--divider)" }}
                >
                  <button
                    type="button"
                    onClick={() => setNewCatIdx((i) => (i + 1) % CATEGORIES.length)}
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: CATEGORIES[newCatIdx].color }} />
                  </button>
                  <input
                    ref={inputRef}
                    disabled={!loaded}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onBlur={handleInputBlur}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && !e.nativeEvent.isComposing) inputRef.current?.blur();
                    }}
                    placeholder={loaded ? "添加一条今日待办，回车保存" : "读取中…"}
                    className="bg-transparent border-none outline-none text-[12.5px] flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setNewRepeatIdx((i) => (i + 1) % REPEATS.length)}
                    className="text-[10px] px-2 py-0.5 rounded-full"
                    style={{ background: "var(--surface-soft)", color: "var(--subtext)" }}
                  >
                    {REPEATS[newRepeatIdx]}
                  </button>
                  <button type="submit" disabled={!loaded} className="w-6 h-6 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl p-2.5 text-center" style={{ background: "var(--surface-soft)" }}>
                    <div className="text-[10px]" style={{ color: "var(--subtext)" }}>本周总专注</div>
                    <div className="mono text-[16px] font-semibold">{(weeklyTotalMin / 60).toFixed(1)}h</div>
                  </div>
                  <div className="rounded-2xl p-2.5 text-center" style={{ background: "var(--surface-soft)" }}>
                    <div className="text-[10px]" style={{ color: "var(--subtext)" }}>完成番茄</div>
                    <div className="mono text-[16px] font-semibold">{weeklyTotalSessions} 轮</div>
                  </div>
                </div>
                <div className="rounded-2xl p-3 grid grid-cols-7 gap-2 items-end h-[120px]" style={{ background: "var(--surface-soft)" }}>
                  {weeklyDays.map((d) => {
                    const h = d.minutes > 0 ? Math.max(12, Math.round((d.minutes / maxDayMin) * 100)) : 5;
                    return (
                      <div key={d.key} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          className="w-full max-w-[24px] rounded-t-md"
                          style={{
                            height: `${h}%`,
                            backgroundColor: d.isToday ? "#3b82f6" : "rgba(148,163,184,0.45)",
                          }}
                        />
                        <span className="text-[10px]" style={{ color: "var(--subtext)" }}>{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
