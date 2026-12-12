import { useRef, useState, type FormEvent } from "react";
import { Check, ListPlus, MoreHorizontal, Plus, Bell } from "lucide-react";
import { addCalendarDays, addFromSchedule, daysBetweenDates, getIsoWeekDays, isDateYMD, weekNames } from "./utils/dateLogic";
import { Categories, type Shared } from "./Tasks";
import type { ScheduleItem } from "./types";

export default function ScheduleView({ s, change, input }: Shared) {
  const today = s.lastLogicalDate;
  const blank: ScheduleItem = { id: 0, title: "", cat: "core", date: today, createdAt: 0 };
  const [draft, set] = useState(blank);
  const [expanded, expand] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const all = [...s.schedules].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "") || a.id - b.id);
  const old = all.filter(a => a.date < today);
  const items = all.filter(a => expanded || a.date >= today);
  function edit(a: ScheduleItem) {
    set(a);
    void input.acquire().then(() => requestAnimationFrame(() => { field.current?.focus(); field.current?.select(); }));
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (!draft.title.trim() || !isDateYMD(draft.date)) return;
    const event = { ...draft, title: draft.title.trim(), id: draft.id || s.nextId, createdAt: draft.createdAt || Date.now() };
    const prev = s.schedules.find(a => a.id === event.id);
    if (!prev || prev.time !== event.time || prev.date !== event.date || prev.reminder !== event.reminder) {
      event.reminded = false; event.snooze = undefined;
    }
    change(x => ({
      ...x, nextId: x.nextId + (draft.id ? 0 : 1),
      schedules: [...x.schedules.filter(a => a.id !== event.id), event],
      todos: x.todos.map(t => t.scheduleId === event.id ? { ...t, title: event.title, cat: event.cat } : t)
    }), draft.id ? "已更新日程" : "已添加日程");
    set(blank);
  }
  return <div className="stack">
    {!!old.length && <button className="left sub" onClick={() => expand(!expanded)}>{expanded ? "收起" : "查看"}已过期 · {old.length}</button>}
    <div className="schedule-scroll cloud-scroll" aria-label="日程时间轴">
      {!items.length ? <p className="empty">暂无即将到来的日程</p> : <div className="schedule-axis">
        {items.map((a, i) => {
          const diff = daysBetweenDates(today, a.date);
          const linked = s.todos.some(t => t.scheduleId === a.id);
          const cat = s.settings.categories.find(c => c.id === a.cat)!;
          return <div key={a.id}>
            {items[i - 1]?.date.slice(0, 7) !== a.date.slice(0, 7) && <h3 className="schedule-month">{a.date.slice(0, 4)} 年 {Number(a.date.slice(5, 7))} 月</h3>}
            <div className="schedule-event" data-expired={diff < 0} onContextMenu={e => { e.preventDefault(); edit(a); }}>
              <span className="schedule-node" style={{ background: cat.color }} title={cat.name} />
              <time className="mono">{a.date.slice(5).replace("-", "/")} 周{weekNames[new Date(a.date + "T12:00").getDay()]}
                {a.time && <small className="line">{a.time}{a.reminder !== undefined && <Bell size={10} />}</small>}</time>
              <button className={"task-title " + (a.done ? "finished" : "")} title={a.title} onClick={() => edit(a)}>{a.title}</button>
              <div className="line">
                <button className="icon" disabled={a.done || linked} title={a.done ? "已完成" : linked ? "已加入" : "加到今日待办"}
                  onClick={() => { change(x => addFromSchedule(x, a), "已加到今日待办"); }}>{linked || a.done ? <Check /> : <ListPlus />}</button>
                <button className="icon" title="编辑日程" onClick={() => edit(a)}><MoreHorizontal /></button>
              </div>
              <span className="schedule-countdown" data-tone={diff === 0 ? "today" : diff > 0 && diff <= 3 ? "soon" : ""}>
                {a.done ? "已完成" : diff === 0 ? "今天" : diff === 1 ? "明天" : diff < 0 ? "已过" + (-diff) + "天" : diff + "天后"}</span>
            </div>
          </div>;
        })}</div>}
    </div>
    <form className="editor" onSubmit={save} onMouseDown={e => input.activateInput(e)} {...input.inputEvents}
      onKeyDown={e => { if (e.key === "Escape" && !e.nativeEvent.isComposing) set(blank); input.inputEvents.onKeyDown(e); }}>
      <div className="line wrap">
        <input type="date" aria-label="目标日期" value={draft.date} required max="9999-12-31" onChange={e => set({ ...draft, date: e.target.value })} />
        {[today, addCalendarDays(today, 1), addCalendarDays(today, 3), addCalendarDays(getIsoWeekDays(today)[0], 7)].map((date, i) =>
          <button type="button" key={i} aria-pressed={draft.date === date} onClick={() => set({ ...draft, date })}>{["今天", "明天", "3天后", "下周一"][i]}</button>)}
      </div>
      <div className="line">
        <input type="time" aria-label="时间" value={draft.time ?? ""} onChange={e => set({ ...draft, time: e.target.value, reminder: e.target.value ? draft.reminder ?? 0 : undefined })} />
        <select aria-label="提前提醒" disabled={!draft.time} value={draft.reminder ?? -1} onChange={e => set({ ...draft, reminder: +e.target.value < 0 ? undefined : +e.target.value })}>
          <option value="-1">不提醒</option><option value="0">准时提醒</option><option value="10">提前 10 分</option>
          <option value="30">提前 30 分</option><option value="60">提前 1 小时</option><option value="1440">提前 1 天</option>
        </select>
        <label className="line sub push"><input type="checkbox" checked={draft.auto ?? s.settings.autoAdd} onChange={e => set({ ...draft, auto: e.target.checked })} />到期加入</label>
      </div>
      <div className="line">
        <input className="schedule-title" ref={field} value={draft.title} aria-label="事件标题" placeholder="事件标题" onChange={e => set({ ...draft, title: e.target.value })} />
        <Categories s={s} cat={draft.cat} set={cat => set({ ...draft, cat })} />
        <button className="primary icon" title={draft.id ? "保存日程" : "添加日程"} disabled={!draft.title.trim()}>{draft.id ? <Check /> : <Plus />}</button>
      </div>
      {!!draft.id && <div className="line">
        <button type="button" onClick={() => set(blank)}>取消编辑</button>
        <button type="button" className="danger push" onClick={() => {
          change(x => ({
            ...x, schedules: x.schedules.filter(a => a.id !== draft.id),
            todos: x.todos.map(t => t.scheduleId === draft.id ? { ...t, scheduleId: undefined } : t)
          }), "已删除日程");
          set(blank);
        }}>删除日程</button>
      </div>}
    </form>
  </div>;
}
