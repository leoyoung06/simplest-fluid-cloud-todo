import { useState, useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import type { AppStoreData, TodoItem } from "../types";
import { recordFocusSessionImmutable } from "../utils/dateLogic";
import type { Change } from "../Tasks";

function playChime(enabled: boolean, volume: number) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext; }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.12);
    osc.frequency.setValueAtTime(783.99, now + 0.24);
    gain.gain.setValueAtTime(Math.max(0.0001, volume / 500), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.onended = () => void ctx.close();
    osc.stop(now + 0.54);
  } catch {
    // ignore audio block
  }
}


export function clock(sec: number) {
  return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
}
interface Round {
  rest: boolean;
  task?: TodoItem;
  total: number;
  left: number;
  end: number;
}
export function useTimer(s: AppStoreData, change: Change, muted: boolean, notify: (msg: string) => void) {
  const prefs = s.settings;
  const [free, setFree] = useState(false);
  const [round, setRound] = useState<Round>();
  const [now, setNow] = useState(Date.now);
  const handled = useRef<Round>();
  const today = s.focusLogs.find(l => l.date === s.lastLogicalDate);
  const sessions = today?.sessions ?? 0;
  const candidate = free ? undefined : s.todos.find(t => t.focused && !t.completed) ?? s.todos.find(t => t.pinned && !t.completed && !t.inbox) ?? s.todos.find(t => !t.completed && !t.inbox);
  const task = round ? round.task : candidate;
  const running = !!round?.end;
  const rest = !!round?.rest;
  const total = round?.total ?? prefs.focus * 60;
  const left = round?.end ? Math.max(0, Math.ceil((round.end - now) / 1000)) : round?.left ?? total;
  const begin = (rest: boolean, minutes: number, task?: TodoItem, run = true) => {
    const start = Date.now();
    setNow(start);
    setRound({ rest, task, total: minutes * 60, left: minutes * 60, end: run ? start + minutes * 60000 : 0 });
  };
  function toggle() {
    if (!round) return begin(false, prefs.focus, candidate);
    const at = Date.now();
    setNow(at);
    setRound({ ...round, left: running ? Math.max(1, Math.ceil((round.end - at) / 1000)) : left, end: running ? 0 : at + left * 1000 });
  }
  function skip(run = s.autoCycle) {
    if (run) begin(false, prefs.focus, candidate);
    else setRound(undefined);
  }
  useEffect(() => {
    let last = Date.now();
    const interval = window.setInterval(() => {
      const at = Date.now();
      if (prefs.pauseOnLock && at - last > 30000) {
        setRound(r => r?.end && r.end > last ? { ...r, left: Math.ceil((r.end - last) / 1000), end: 0 } : r);
      }
      last = at; setNow(at);
    }, running ? 250 : 1000);
    return () => clearInterval(interval);
  }, [running, prefs.pauseOnLock]);
  useEffect(() => {
    if (!prefs.pauseOnLock || !("__TAURI_INTERNALS__" in window)) return;
    const detach = listen("session-locked", () => {
      setRound(r => r?.end ? { ...r, left: Math.max(1, Math.ceil((r.end - Date.now()) / 1000)), end: 0 } : r);
    });
    return () => { void detach.then(f => f()).catch(() => { }); };
  }, [prefs.pauseOnLock]);
  useEffect(() => {
    if (!round?.end || left > 0 || handled.current === round) return;
    handled.current = round;
    playChime(s.soundEnabled && !muted && prefs.volume > 0, prefs.volume);
    if (round.rest) skip();
    else {
      const ended = new Date(round.end);
      change(x => recordFocusSessionImmutable(x, round.total / 60, round.task?.cat ?? null, ended));
      const long = prefs.longEvery > 0 && (sessions + 1) % prefs.longEvery === 0;
      begin(true, long ? prefs.longRest : prefs.rest, round.task);
    }
  }, [round, left]);
  function focus(t?: TodoItem) {
    setFree(t ? false : !free);
    change(x => ({ ...x, todos: x.todos.map(y => ({ ...y, focused: y.id === t?.id })) }));
    if (round) notify("已设为下一轮专注，本轮归属保持不变");
  }
  return {
    round, task, candidate, focus, free, rest, now, running, total, left, sessions, today,
    toggle, skip, reset: () => setRound(undefined), clear: () => { setFree(false); setRound(undefined); },
    title: task?.title ?? "自由专注", percent: 100 * (1 - left / total)
  };
}
