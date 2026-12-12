import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Pin, ChevronUp, Settings, RotateCcw, Pause, Play, Repeat, Timer, Bell } from "lucide-react";
import { Tasks, type Change } from "./Tasks";
import ScheduleView from "./ScheduleView";
import SettingsView from "./SettingsView";
import Report from "./Report";
import { useTimer, clock } from "./hooks/useTimer";
import { useOverlayInput } from "./hooks/useOverlayInput";
import { usePersistentStore } from "./hooks/usePersistentStore";
import { complete, duration, dueAt } from "./utils/dateLogic";
import type { AppStoreData, ScheduleItem, CloudState } from "./types";
const SUB_VIEWS = [
  { id: "todo", label: "待办", title: "今日待办" },
  { id: "schedule", label: "日程", title: "日程时间轴" },
  { id: "report", label: "周报", title: "专注周报" },
  { id: "settings", label: "设置", title: "偏好设置" },
] as const;
const SLIT_HITBOX = { width: 112, height: 14 };
const BREAK_HITBOX = { width: 344, height: 48 };
const SLIT_PULL_HITBOX = { width: SLIT_HITBOX.width, height: 72 };
const BREAK_PULL_HITBOX = { width: BREAK_HITBOX.width, height: 88 };
const EXPANDED_HITBOX = { width: 392, height: 560 };
const PEEK_HEIGHT = 5;
const PULL_THRESHOLD = 3;
const PULL_LEAD = 16;
const OPEN_MS = 300;
const CLOSE_MS = 240;

type PanelMode = "closed" | "ready" | "pulling" | "expanded";

export default function App() {
  const { store, updateStore, loaded, error } = usePersistentStore();
  const overlayInput = useOverlayInput();
  const { isInputLocked, lockInput, releaseInput } = overlayInput;

  const [panelMode, setPanelMode] = useState<PanelMode>("closed");
  const [isPeeking, setIsPeeking] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [closingFrom, setClosingFrom] = useState<"panel" | "break" | null>(null);
  const [hitbox, setHitbox] = useState(SLIT_HITBOX);
  const [isPinned, setIsPinned] = useState(false);
  const [fullscreen, setIsFullscreenHidden] = useState(false);
  const pasteOnOpen = useRef(false);
  const [focusRequested, setFocusRequested] = useState(false);
  const [activeSubView, setActiveSubView] = useState<(typeof SUB_VIEWS)[number]>(SUB_VIEWS[0]);

  const prefs = store.settings;
  const [hideUntil, setHideUntil] = useState(0);
  const [toast, setToast] = useState("");
  const undo = useRef<AppStoreData>();
  const timeout = useRef<number>();
  function notify(msg: string, before?: AppStoreData) {
    clearTimeout(timeout.current); undo.current = before; setToast(msg);
    timeout.current = window.setTimeout(() => { setToast(""); undo.current = undefined; }, 5000);
  }
  const change: Change = (fn, msg) => {
    if (msg) notify(msg, store);
    updateStore(fn);
  };
  function revert() {
    const before = undo.current;
    if (!before || before.lastLogicalDate !== store.lastLogicalDate) return;
    updateStore(x => ({ ...x, todos: before.todos, schedules: before.schedules, history: before.history }));
    notify("已撤销");
  }
  const timer = useTimer(store, change, (fullscreen && prefs.muteFullscreen) || hideUntil > Date.now(), notify);
  const isFullscreenHidden = (fullscreen && prefs.avoidFullscreen) || hideUntil > timer.now;
  const [light, setLight] = useState(() => matchMedia("(prefers-color-scheme:light)").matches);
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme:light)");
    const sync = () => setLight(query.matches);
    query.addEventListener("change", sync);
    if (!("__TAURI_INTERNALS__" in window)) return () => query.removeEventListener("change", sync);
    const hide = listen<string>("hide-cloud", ({ payload }) => {
      const d = new Date(); d.setHours(24, 0, 0, 0);
      setHideUntil(payload === "tomorrow" ? d.getTime() : payload === "hide" ? Infinity : Date.now() + (payload === "half" ? 30 : 60) * 60000);
      setPanelMode("closed"); setIsPinned(false);
    });
    return () => { query.removeEventListener("change", sync); void hide.then(fn => fn()).catch(() => { }); };
  }, []);
  useEffect(() => { if (loaded) void invoke("select_monitor", { name: prefs.monitor }).catch(() => { }); }, [loaded, prefs.monitor]);
  const skin = prefs.followSystem ? (light ? "light-cloud" : "dark-fluid") : store.skin;
  const [generation, setGeneration] = useState(0);
  const [alert, setAlert] = useState<ScheduleItem>();
  const due = store.schedules.filter(a => !a.done && !a.reminded && a.reminder !== undefined && a.time &&
    (a.snooze ?? dueAt(a)) <= timer.now && (a.snooze ?? dueAt(a)) > timer.now - 86400000).sort((a, b) => dueAt(a) - dueAt(b))[0];
  useEffect(() => {
    if (!alert && due && !isFullscreenHidden) setAlert(due);
  }, [due, alert, isFullscreenHidden]);
  const reminder = alert && store.schedules.find(a => a.id === alert.id && !a.done && !a.reminded);
  useEffect(() => {
    if (!alert) return;
    if (!reminder) { setAlert(undefined); return; }
    if (isFullscreenHidden) return;
    const t = setTimeout(() => dismiss(false), 20000); return () => clearTimeout(t);
  }, [alert, isFullscreenHidden, !!reminder]);
  function dismiss(later: boolean) {
    if (!alert) return;
    const snooze = later ? Date.now() + 5 * 60000 : undefined;
    change(x => ({ ...x, schedules: x.schedules.map(a => a.id === alert.id ? { ...a, snooze, reminded: !later } : a) }));
    setAlert(undefined);
  }
  const count = store.todos.filter(t => t.completed).length;
  const total = store.todos.length;
  const allDone = total > 0 && count === total;
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    setCelebrate(allDone);
    const t = setTimeout(() => setCelebrate(false), 1800); return () => clearTimeout(t);
  }, [allDone]);
  const progress = timer.round ? timer.percent : total && !allDone ? 100 * count / total : celebrate ? 100 : 0;
  const tint = timer.rest || celebrate ? "#10b981" : timer.round && !timer.running ? "#f4a624" :
    prefs.categories.find(c => c.id === timer.task?.cat)?.color ?? prefs.accent;

  const sheetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelHeight = useRef(EXPANDED_HITBOX.height);
  const canSyncPanelHitbox = useRef(false);
  const pullOriginY = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverReadyRef = useRef<number | null>(null);
  const previousHitbox = useRef(SLIT_HITBOX);

  const isExpanded = panelMode === "expanded";
  const isPulling = panelMode === "pulling";
  const panelVisible = isExpanded || isPulling;
  const preview = panelMode === "ready" && prefs.preview && isPeeking;
  const isBreak = !!reminder || (timer.rest && prefs.popout) || preview;
  const compactState: CloudState = isBreak ? "break-popout" : isPeeking ? "peeking" : "slit";
  const compactHitbox = isBreak ? BREAK_HITBOX : SLIT_HITBOX;
  const pullHitbox = isBreak ? BREAK_PULL_HITBOX : SLIT_PULL_HITBOX;
  const hitboxTarget = panelVisible ? EXPANDED_HITBOX
    : preview ? BREAK_HITBOX : panelMode === "ready" ? pullHitbox : compactHitbox;

  const syncPanelHitbox = useCallback(() => {
    const height = panelHeight.current;
    setHitbox((current) => current.height === height && current.width === EXPANDED_HITBOX.width
      ? current : { ...EXPANDED_HITBOX, height });
  }, []);

  // The mounted panel keeps its natural dimensions even while the shell clips it.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const measurePanel = () => {
      panelHeight.current = Math.ceil(panel.getBoundingClientRect().height);
      if (canSyncPanelHitbox.current) syncPanelHitbox();
    };
    measurePanel();
    const observer = new ResizeObserver(measurePanel);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [syncPanelHitbox]);

  // Keep the DOM hover target and Win32 hitbox independent of animated grid rows.
  useLayoutEffect(() => {
    const previous = previousHitbox.current;
    canSyncPanelHitbox.current = false;
    const closing = previous === EXPANDED_HITBOX && hitboxTarget !== EXPANDED_HITBOX ? "panel"
      : (previous === BREAK_HITBOX || previous === BREAK_PULL_HITBOX)
        && (hitboxTarget === SLIT_HITBOX || hitboxTarget === SLIT_PULL_HITBOX) ? "break" : null;

    setClosingFrom(closing);
    if (!closing) {
      previousHitbox.current = hitboxTarget;
      setHitbox(hitboxTarget);
    }

    let frame: number | undefined;
    const timer = closing || isExpanded ? window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        setClosingFrom(null);
        if (isExpanded) {
          canSyncPanelHitbox.current = true;
          syncPanelHitbox();
        } else {
          previousHitbox.current = hitboxTarget;
          setHitbox(hitboxTarget);
        }
      });
    }, closing ? CLOSE_MS : OPEN_MS) : undefined;

    return () => {
      window.clearTimeout(timer);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [hitboxTarget, isExpanded, syncPanelHitbox]);

  useLayoutEffect(() => {
    invoke("update_cloud_hitbox", isFullscreenHidden ? { width: 0, height: 0 } : hitbox).catch(() => { });
  }, [hitbox, isFullscreenHidden]);

  const cancelPeek = useCallback(() => {
    if (hoverReadyRef.current !== null) window.clearTimeout(hoverReadyRef.current);
    hoverReadyRef.current = null;
    setIsPeeking(false);
  }, []);

  const openCloud = useCallback(() => {
    cancelPeek();
    setActiveSubView(SUB_VIEWS[0]);
    setPanelMode("expanded");
  }, [cancelPeek]);

  const closeCloud = useCallback(() => {
    pullOriginY.current = null;
    cancelPeek();
    setFocusRequested(false);
    setPanelMode("closed");
  }, [cancelPeek]);

  useEffect(() => {
    if (isFullscreenHidden) {
      pullOriginY.current = null;
      cancelPeek();
      setIsHovered(false);
      setPanelMode((mode) => mode === "expanded" ? "expanded" : "closed");
    }
  }, [isFullscreenHidden, cancelPeek]);

  useEffect(() => {
    if (!panelVisible || isHovered || isPinned || isInputLocked || isFullscreenHidden) return;
    const timer = window.setTimeout(closeCloud, prefs.delay);
    return () => window.clearTimeout(timer);
  }, [panelVisible, isHovered, isPinned, isInputLocked, isFullscreenHidden, closeCloud, prefs.delay]);

  useEffect(() => {
    if (!isExpanded || isFullscreenHidden) releaseInput();
  }, [isExpanded, isFullscreenHidden, releaseInput]);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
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
    }).catch(() => { });

    const openRequested = async () => {
      if (!active) return;
      try {
        const request = await invoke<number>("take_open_request");
        if (!request || !active) return;
        pasteOnOpen.current = request === 2;
        setHideUntil(0);
        openCloud();
        lockInput();
        setFocusRequested(true);
      } catch {
        // The native window is unavailable in browser previews.
      }
    };
    const openListener = listen("open-cloud", openRequested);
    openListener.then(openRequested).catch(() => { });

    return () => {
      active = false;
      if (hoverReadyRef.current !== null) window.clearTimeout(hoverReadyRef.current);
      hoverReadyRef.current = null;
      fullscreenListener.then((unlisten) => unlisten()).catch(() => { });
      openListener.then((unlisten) => unlisten()).catch(() => { });
    };
  }, [lockInput, openCloud]);

  useEffect(() => {
    if (!focusRequested || !loaded || !isExpanded || isFullscreenHidden || !inputRef.current) return;
    inputRef.current.focus({ preventScroll: true });
    if (pasteOnOpen.current) {
      pasteOnOpen.current = false;
      const field = inputRef.current;
      void navigator.clipboard.readText().then(text => {
        if (field.isConnected && document.activeElement === field && !field.value) {
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          set?.call(field, text);
          field.dispatchEvent(new Event("input", { bubbles: true }));
        } else notify("保留当前草稿，请手动粘贴");
      }).catch(() => notify("无法读取剪贴板，请按 Ctrl + V"));
    }
    setFocusRequested(false);
  }, [focusRequested, loaded, isFullscreenHidden, isExpanded, activeSubView]);

  const handleMouseEnter = (event: React.MouseEvent<HTMLDivElement>) => {
    setIsHovered(true);
    pullOriginY.current = event.clientY;
    if (panelVisible || hoverReadyRef.current !== null) return;
    if (!isBreak) setIsPeeking(true);
    hoverReadyRef.current = window.setTimeout(() => {
      hoverReadyRef.current = null;
      setPanelMode((mode) => mode === "closed" ? "ready" : mode);
    }, 300);
  };

  const handleMouseMove = ({ clientY }: React.MouseEvent<HTMLDivElement>) => {
    if (isExpanded || pullOriginY.current === null) return;
    if (isBreak && clientY < 46) return;
    if (!isPulling) {
      pullOriginY.current = Math.min(pullOriginY.current, clientY);
      if (clientY - pullOriginY.current < PULL_THRESHOLD) return;
    }

    const height = panelHeight.current;
    const minReveal = isBreak ? BREAK_HITBOX.height : 8 + PEEK_HEIGHT;
    const reveal = Math.max(minReveal, clientY + PULL_LEAD);
    if (reveal >= height * .52) {
      openCloud();
      return;
    }

    sheetRef.current?.style.setProperty("--cloud-pull-row", `${reveal / height}fr`);
    if (!isPulling) {
      cancelPeek();
      setActiveSubView(SUB_VIEWS[0]);
      setPanelMode("pulling");
    }
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    pullOriginY.current = null;
    if (panelMode === "ready") closeCloud();
    else cancelPeek();
  };

  function go(index: number) {
    releaseInput(); setToast(""); setActiveSubView(SUB_VIEWS[index]);
    panelRef.current?.scrollTo(0, 0);
  }
  function collapse() { setIsPinned(false); closeCloud(); }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!loaded || !isExpanded || isFullscreenHidden || e.isComposing || e.defaultPrevented) return;
      if (e.key === "Escape") { collapse(); return; }
      if (!e.ctrlKey || e.altKey) return;
      if (e.key === "Enter") timer.toggle();
      else if (["1", "2", "3"].includes(e.key)) go(Number(e.key) - 1);
      else if (e.key.toLowerCase() === "z" && !(e.target instanceof HTMLInputElement)) revert();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const shared = { s: store, change, input: overlayInput, notify };
  const lastTask = store.todos.find(t => t.id === timer.task?.id && !t.completed);
  const reminderBar = reminder && <>
    <Bell size={15} /><span className="grow truncate">{reminder.time} · {reminder.title}</span>
    <button onClick={() => dismiss(true)}>稍后 5 分</button><button onClick={() => dismiss(false)}>知道了</button>
  </>;
  const finish = () => { if (lastTask) change(x => complete(x, lastTask), "已完成任务"); };
  const timeText = clock(timer.left);
  return <div className={"shell " + (prefs.motion ? "" : "still")} hidden={isFullscreenHidden} aria-hidden={isFullscreenHidden}
    style={{ "--accent": prefs.accent, "--alpha": prefs.opacity / 100, "--tint": tint } as React.CSSProperties}>
    <div onMouseEnter={handleMouseEnter} onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}
      onClick={(isPulling || !panelVisible) && !closingFrom ? openCloud : undefined}
      className="cloud-hover-area relative" data-panel-visible={panelVisible} data-closing={closingFrom}
      style={{ ...hitbox, "--cloud-open-duration": OPEN_MS + "ms", "--cloud-close-duration": CLOSE_MS + "ms" } as React.CSSProperties}>
      <div className={"fluid-cloud cloud-compact state-" + compactState + " theme-" + skin}>
        <div className="cloud-track cloud-peek-track" aria-hidden><div className="cloud-clip"><div style={{ height: PEEK_HEIGHT }} /></div></div>
        <div className="cloud-track cloud-slit-track"><div className="cloud-clip">
          <button type="button" className="cloud-slit-content" aria-label="展开流体云" tabIndex={panelVisible || isBreak ? -1 : 0}>
            <span className="cloud-slit-glow"><span className="cloud-slit-progress" style={{ width: progress + "%", background: tint, color: tint }} /></span>
          </button>
        </div></div>
        <div className="cloud-track cloud-break-track"><div className="cloud-clip">
          <div className="cloud-content cloud-break-content line" {...(isBreak && !panelVisible ? {} : { inert: "" })}
            onClick={e => { if ((e.target as Element).closest("button")) e.stopPropagation(); }}>
            {reminderBar ?? <>
              <i style={{ background: tint }} /><span className="grow truncate">{timer.rest ? "休息一下" : timer.round ? timer.title : allDone ? "今日待办已完成" : timer.title}</span>
              <b className="mono">{timeText}</b>
              {timer.rest ? <>{lastTask && <button onClick={finish}>完成任务</button>}<button onClick={() => timer.skip(true)}>继续专注</button></> :
                <span className="sub">{count} / {total}</span>}
            </>}
          </div>
        </div></div>
      </div>
      <div ref={sheetRef} className={"fluid-cloud cloud-panel state-" + panelMode + " theme-" + skin}>
        <div className="cloud-track cloud-panel-track"><div className="cloud-clip">
          <div ref={panelRef} className="cloud-content cloud-panel-content cloud-scroll" data-toast={!!toast} {...(isExpanded ? {} : { inert: "" })}>
            <header className="line">
              <strong>{activeSubView.title}</strong>
              {activeSubView.id === "todo" && <span className="sub mono">{count}/{total}</span>}
              <div className="cloud-view-switch push" role="group" aria-label="卡片视图">
                {SUB_VIEWS.slice(0, 3).map((v, i) => <button key={v.id} aria-pressed={activeSubView === v} onClick={() => go(i)}>{v.label}</button>)}
              </div>
              <button className="icon" title="设置" aria-pressed={activeSubView.id === "settings"} onClick={() => go(activeSubView.id === "settings" ? 0 : 3)}><Settings /></button>
              <button className="icon" title="固定卡片" aria-label="固定卡片" aria-pressed={isPinned} onClick={() => setIsPinned(!isPinned)}><Pin /></button>
              <button className="icon" title="收起卡片" aria-label="收起卡片" onClick={collapse}><ChevronUp /></button>
            </header>
            {reminderBar && <div className="banner line">{reminderBar}</div>}
            {error && <div className="danger">{error}</div>}
            {!loaded ? <p className="empty">正在读取本地待办…</p> : <>
              <div hidden={activeSubView.id !== "todo"} className="stack">
                <section className="timer">
                  <div className="line"><i className={timer.running ? "dot-breathing" : ""} style={{ background: tint }} />
                    <b className="grow truncate" title={timer.title}>{timer.rest ? "休息一下" : timer.title}</b>
                    <button title="设置专注时长" className="clock mono" onClick={() => go(3)}>{timeText}</button></div>
                  <div className="track"><div style={{ width: timer.percent + "%" }} /></div>
                  <div className="line">
                    <span className="sub">今日 {duration(timer.today?.minutes ?? 0)}</span>
                    {prefs.longEvery > 0 && prefs.longEvery <= 6 && <div className="dots" title={"今日 " + timer.sessions + " 轮"}>{Array.from({ length: prefs.longEvery }, (_, i) =>
                      <i key={i} className={i < (timer.sessions % prefs.longEvery || (timer.sessions && timer.rest ? prefs.longEvery : 0)) ? "lit" : ""} />)}</div>}
                    <button className="icon push" aria-pressed={timer.free} title="自由专注" onClick={() => timer.free ? timer.focus(store.todos.find(t => !t.completed && !t.inbox)) : timer.focus()}><Timer /></button>
                    <button className="icon" title={store.autoCycle ? "关闭自动循环" : "开启自动循环"} aria-pressed={store.autoCycle} onClick={() => change(x => ({ ...x, autoCycle: !x.autoCycle }))}><Repeat /></button>
                    <button className="icon" title="重置" onClick={timer.reset}><RotateCcw /></button>
                    <button className="primary line" onClick={timer.toggle}>{timer.running ? <Pause size={12} /> : <Play size={12} />}{timer.running ? "暂停" : timer.round ? "继续" : "开始"}</button>
                  </div>
                  {timer.rest && <div className="line feedback"><span>本轮已结束</span>{lastTask && <button className="push" onClick={finish}>完成任务</button>}
                    <button onClick={() => timer.skip(true)}>继续专注</button><button onClick={() => timer.skip()}>跳过</button></div>}
                </section>
                <Tasks key={generation} {...shared} field={inputRef} current={timer.task?.id} focus={timer.focus} openSchedule={() => go(1)} />
              </div>
              {activeSubView.id === "schedule" && <ScheduleView {...shared} />}
              {activeSubView.id === "report" && <Report s={store} />}
              {activeSubView.id === "settings" && <SettingsView {...shared} onRestore={() => { timer.clear(); setGeneration(x => x + 1); undo.current = undefined; setAlert(undefined); go(0); }} />}
            </>}
            {toast && <div className="toast line" role="status"><span className="truncate">{toast}</span>{undo.current && <button className="push" onClick={revert}>撤销</button>}</div>}
          </div>
        </div></div>
      </div>
    </div>
  </div>;
}
