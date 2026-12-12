import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addCalendarDays, duration, formatDateYMD, getIsoWeekDays, weekNames } from "./utils/dateLogic";
import type { AppStoreData } from "./types";

export default function Report({ s }: { s: AppStoreData; }) {
  const [mode, setMode] = useState<"周" | "月">("周");
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState("");
  const today = s.lastLogicalDate;
  const weekly = mode === "周";
  function days(n: number) {
    if (weekly) return getIsoWeekDays(addCalendarDays(today, n * 7));
    const d = new Date(today + "T12:00"); d.setDate(1); d.setMonth(d.getMonth() + n);
    const first = formatDateYMD(d); d.setMonth(d.getMonth() + 1, 0);
    return Array.from({ length: d.getDate() }, (_, i) => addCalendarDays(first, i));
  }
  const dates = days(offset), prev = days(offset - 1);
  const logs = s.focusLogs.filter(l => dates.includes(l.date));
  const total = logs.reduce((sum, l) => sum + l.minutes, 0);
  const sessions = logs.reduce((sum, l) => sum + l.sessions, 0);
  const delta = total - s.focusLogs.filter(l => prev.includes(l.date)).reduce((sum, l) => sum + l.minutes, 0);
  const completed = s.history.filter(h => dates.includes(h.date));
  const peak = Math.max(1, ...logs.map(l => l.minutes));
  const byDay = new Map(logs.map(l => [l.date, l]));
  const goal = s.settings.weeklyGoal;
  let streak = 0;
  const active = new Set(s.focusLogs.filter(l => l.minutes).map(l => l.date));
  for (let t = active.has(today) ? today : addCalendarDays(today, -1); active.has(t); t = addCalendarDays(t, -1))streak++;
  const history = completed.filter(h => !selected || h.date === selected).reverse();
  return <div className="report stack cloud-scroll">
    <div className="line">
      <button aria-pressed={weekly} onClick={() => { setMode("周"); setOffset(0); select(""); }}>周</button>
      <button aria-pressed={!weekly} onClick={() => { setMode("月"); setOffset(0); select(""); }}>月</button>
      <button className="icon push" title={"上一" + mode} onClick={() => { setOffset(offset - 1); select(""); }}><ChevronLeft /></button>
      <button onClick={() => { setOffset(0); select(""); }}>{offset === 0 ? "本" + mode + " · " : ""}{weekly ? dates[0].slice(5) + " — " + dates[6].slice(5) : dates[0].slice(0, 7)}</button>
      <button className="icon" disabled={!offset} title={"下一" + mode} onClick={() => { setOffset(offset + 1); select(""); }}><ChevronRight /></button>
    </div>
    <div className="stats">{[["专注时长", duration(total)], ["番茄", sessions + " 轮"], ["完成任务", completed.length + " 项"]].map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
    <div className="sub line">较上{mode}{delta === 0 ? "持平" : (delta > 0 ? "增加 " : "减少 ") + duration(Math.abs(delta))}
      <span className="push">当前连续专注 {streak} 天</span></div>
    {weekly && <div className="line">目标 {duration(goal)}<div className="grow track"><div style={{ width: Math.min(100, 100 * total / goal) + "%" }} /></div>{Math.round(100 * total / goal)}%</div>}
    <div className={weekly ? "bars" : "calendar"}>
      {!weekly && Array.from("一二三四五六日", d => <small key={d}>{d}</small>)}
      {dates.map((date, i) => {
        const min = byDay.get(date)?.minutes ?? 0;
        const jobs = completed.filter(h => h.date === date).length;
        return <button key={date} title={date + " · " + duration(min) + " · 完成 " + jobs + " 项"} aria-pressed={selected === date}
          onClick={() => select(selected === date ? "" : date)}
          style={weekly ? {} : {
            gridColumnStart: i === 0 ? ((new Date(date + "T12:00").getDay() + 6) % 7) + 1 : undefined,
            background: min ? "color-mix(in srgb,var(--accent) " + (14 + min / peak * 55) + "%,transparent)" : undefined
          }}>
          {weekly ? <><small>{min || ""}</small><div style={{ height: Math.max(2, 52 * min / peak), background: date === today ? "var(--accent)" : undefined }} />{weekNames[(i + 1) % 7]}</> : Number(date.slice(-2))}
        </button>;
      })}
    </div>
    <h3>专注分布</h3>
    {([...s.settings.categories, { id: "free", name: "自由专注", color: "#9481dc" }] as const).map(c => {
      const min = logs.reduce((sum, l) => sum + (c.id === "free" ? l.free ?? 0 : l.byCategory[c.id]), 0);
      const pct = total ? Math.round(min * 100 / total) : 0;
      if (!min && c.id === "free") return null;
      return <div className="distribution" key={c.id}><span>{c.name}</span>
        <div className="track"><div style={{ background: c.color, width: pct + "%" }} /></div>
        <small>{duration(min)} · {pct}%</small></div>;
    })}
    <h3>{selected || "本期"}完成记录 · {history.length}</h3>
    {history.map((h, i) => <div className="line" key={i}><small>{h.date.slice(5)}</small><span className="grow full">{h.title}</span></div>)}
    {!history.length && <small>暂无完成记录，历史任务从升级后开始记录。</small>}
  </div>;
}
