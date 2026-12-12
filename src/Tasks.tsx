import { useState, useRef, useEffect, type FormEvent } from "react";
import { Check, GripVertical, Pin, Repeat, Target, MoreHorizontal, Plus, ClipboardPaste, Inbox, X } from "lucide-react";
import { addCalendarDays, getIsoWeekDays, recognize, repeats, weekNames, complete } from "./utils/dateLogic";
import type { AppStoreData, CategoryId, RepeatRule, ScheduleItem, TodoItem } from "./types";
import type { useOverlayInput } from "./hooks/useOverlayInput";

export type Change = (action: (s: AppStoreData) => AppStoreData, message?: string) => void;
export type Input = ReturnType<typeof useOverlayInput>;
export interface Shared {
  s: AppStoreData;
  change: Change;
  input: Input;
  notify: (message: string) => void;
}
type Draft = { title: string; cat: CategoryId; repeat: RepeatRule; weekdays?: number[]; date?: string; time?: string; reminder?: number; inbox?: boolean; };
export function insert(s: AppStoreData, d: Draft): AppStoreData {
  const { date, ...rest } = d;
  if (!date || date <= s.lastLogicalDate) {
    const day = new Date(s.lastLogicalDate + "T12:00").getDay();
    const active = d.weekdays?.length ? d.weekdays : d.repeat === "工作日" ? [1, 2, 3, 4, 5] : undefined;
    if (active && !active.includes(day)) {
      const distance = Math.min(...active.map(n => (n + 7 - day) % 7));
      return insert(s, { ...d, date: addCalendarDays(s.lastLogicalDate, distance) });
    }
  }
  const id = s.nextId;
  if (date && (date > s.lastLogicalDate || d.time)) {
    const item: ScheduleItem = { ...rest, date, id, createdAt: Date.now(), auto: true };
    return { ...s, nextId: id + 1, schedules: [...s.schedules, item] };
  }
  return { ...s, nextId: id + 1, todos: [{ ...rest, id, completed: false, focused: false, carriedOver: false }, ...s.todos] };
}

export function Rules({ value, days, onChange }: { value: RepeatRule; days?: number[]; onChange: (rule: RepeatRule, days?: number[]) => void; }) {
  return <>
    <select aria-label="重复周期" value={days?.length ? "指定日" : value} onChange={e => e.target.value === "指定日" ? onChange("每周", [1]) : onChange(e.target.value as RepeatRule)}>
      {repeats.map(r => <option key={r}>{r}</option>)}<option>指定日</option>
    </select>
    {!!days?.length && <div className="days">{[1, 2, 3, 4, 5, 6, 0].map(n => <button type="button" aria-pressed={days.includes(n)} key={n}
      onClick={() => onChange("每周", days.includes(n) ? days.length === 1 ? days : days.filter(x => x !== n) : [...days, n])}>{weekNames[n]}</button>)}</div>}
  </>;
}
export function Categories({ s, cat, set }: { s: AppStoreData; cat: CategoryId; set: (id: CategoryId) => void; }) {
  return <select aria-label="任务分类" value={cat} style={{ color: s.settings.categories.find(c => c.id === cat)?.color }} onChange={e => set(e.target.value as CategoryId)}>
    {s.settings.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
  </select>;
}
export function Tasks({ s, change, input, notify, field, current, focus, openSchedule }: Shared & {
  field: React.RefObject<HTMLInputElement>; current?: number; focus: (t: TodoItem) => void; openSchedule: () => void;
}) {
  const [filter, setFilter] = useState<CategoryId | "all" | "inbox">("all");
  const [cat, setCat] = useState<CategoryId>("core");
  const [title, setTitle] = useState("");
  const [repeat, setRepeat] = useState<RepeatRule>("单次");
  const [days, setDays] = useState<number[]>();
  const [ignore, setIgnore] = useState(false);
  const [edit, setEdit] = useState<TodoItem>();
  const [date, setDate] = useState("");
  const [expanded, setExpanded] = useState(0);
  const editor = useRef<HTMLInputElement>(null);
  const drag = useRef<number>();
  const today = s.lastLogicalDate;
  const smart = recognize(title, today);
  const parsed = smart.matched && !ignore && s.settings.smartDates && filter !== "inbox";
  const visible = s.todos.filter(t => filter === "all" || (filter === "inbox" ? t.inbox : t.cat === filter));
  const done = visible.filter(t => t.completed);
  const pending = visible.filter(t => !t.completed).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const ordered = s.showCompleted ? [...pending, ...done] : pending;
  const setRule = (r: RepeatRule, w?: number[]) => { setRepeat(r); setDays(w); setIgnore(true); };
  function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const d: Draft = { title: title.trim(), cat, repeat, weekdays: days, inbox: filter === "inbox" };
    if (parsed) Object.assign(d, { title: smart.title, repeat: smart.repeat, weekdays: smart.weekdays, date: smart.date, time: smart.time, reminder: smart.time ? 0 : undefined });
    const created = insert(s, d);
    const future = created.schedules.length > s.schedules.length && created.schedules[s.schedules.length].date > today;
    change(x => insert(x, d), future ? "已安排至 " + created.schedules[s.schedules.length].date : "已添加待办");
    setTitle(""); setIgnore(false); setRepeat("单次"); setDays(undefined); field.current?.focus();
  }
  function start(t: TodoItem) {
    setEdit(t); setDate("");
    void input.acquire().then(() => requestAnimationFrame(() => { editor.current?.focus(); editor.current?.select(); }));
  }
  function save() {
    if (!edit?.title.trim()) return;
    const item = { ...edit, title: edit.title.trim() };
    change(x => {
      const events = x.schedules.map(a => a.id === item.scheduleId ? { ...a, title: item.title, cat: item.cat } : a);
      if (!date) return { ...x, todos: x.todos.map(t => t.id === item.id ? item : t), schedules: events };
      const existing = events.find(a => a.id === item.scheduleId);
      const event: ScheduleItem = {
        ...existing, id: existing?.id ?? x.nextId, createdAt: existing?.createdAt ?? Date.now(),
        date, title: item.title, cat: item.cat, auto: true, reminded: false, snooze: undefined, done: false, repeat: item.repeat, weekdays: item.weekdays, pinned: item.pinned
      };
      return {
        ...x, nextId: x.nextId + (existing ? 0 : 1), todos: x.todos.filter(t => t.id !== item.id),
        schedules: [...events.filter(a => a.id !== event.id), event]
      };
    }, date ? "已移至 " + date : "已保存");
    setEdit(undefined); input.releaseInput();
  }
  function drop(to: TodoItem) {
    const from = drag.current; drag.current = undefined;
    if (!from || from === to.id || to.completed) return;
    change(x => {
      const arr = [...x.todos], a = arr.findIndex(t => t.id === from), b = arr.findIndex(t => t.id === to.id);
      if (a < 0 || b < 0 || !!arr[a].pinned !== !!to.pinned) return x;
      arr.splice(b, 0, ...arr.splice(a, 1));
      return { ...x, todos: arr };
    }, "已调整顺序");
  }
  useEffect(() => { if (edit && !s.todos.some(t => t.id === edit.id)) setEdit(undefined); }, [s, edit]);
  return <>
    <nav className="filters">
      {([{ id: "all", name: "全部" }, ...s.settings.categories, { id: "inbox", name: "收集箱" }] as const).map(c =>
        <button key={c.id} title={c.name} aria-pressed={filter === c.id} onClick={() => {
          setFilter(c.id); if (c.id !== "all" && c.id !== "inbox") setCat(c.id);
        }}>{c.id === "inbox" ? <Inbox size={15} /> : <>{'color' in c && <i style={{ background: c.color }} />}{c.name}</>}</button>)}
    </nav>
    {edit ? <form className="editor" {...input.inputEvents} onKeyDown={e => {
      if (e.key === "Escape" && !e.nativeEvent.isComposing) { setEdit(undefined); e.stopPropagation(); } input.inputEvents.onKeyDown(e);
    }} onMouseDown={e => input.activateInput(e)} onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="line"><input ref={editor} value={edit.title} aria-label="编辑任务" onChange={e => setEdit({ ...edit, title: e.target.value })} />
        <button type="button" onClick={() => { setEdit(undefined); input.releaseInput(); }}>取消</button><button className="primary">保存</button></div>
      <div className="line wrap"><Categories s={s} cat={edit.cat} set={cat => setEdit({ ...edit, cat, inbox: false })} />
        <Rules value={edit.repeat} days={edit.weekdays} onChange={(repeat, weekdays) => setEdit({ ...edit, repeat, weekdays })} />
        <button type="button" aria-pressed={!!edit.pinned} onClick={() => setEdit({ ...edit, pinned: !edit.pinned })}>{edit.pinned ? "取消置顶" : "置顶"}</button>
        {edit.inbox && <button type="button" onClick={() => setEdit({ ...edit, inbox: false })}>移出收集箱</button>}
      </div>
      {!edit.completed && <div className="line wrap"><span>移至</span>
        <button type="button" onClick={() => setDate(addCalendarDays(today, 1))}>明天</button>
        <button type="button" onClick={() => setDate(addCalendarDays(getIsoWeekDays(today)[0], 7))}>下周一</button>
        <input type="date" aria-label="延期至" min={addCalendarDays(today, 1)} max="9999-12-31" value={date} onChange={e => setDate(e.target.value)} /></div>}
      <div className="line">{!edit.completed && <button type="button" onClick={() => { save(); focus(edit); }}>设为当前专注</button>}
        <button type="button" className="danger push" onClick={() => {
          change(x => ({ ...x, todos: x.todos.filter(t => t.id !== edit.id), schedules: x.schedules.map(a => a.id === edit.scheduleId ? { ...a, auto: false } : a) }), "已删除待办");
          setEdit(undefined);
        }}>删除任务</button></div>
    </form> : <>
      <div className="todo-scroll" id="today-todo-list">
        {!ordered.length && <p className="empty">{done.length ? "本组任务已完成" : filter === "inbox" ? "先记下来，稍后再整理" : "暂无待办"}</p>}
        {ordered.map(t => {
          const c = s.settings.categories.find(c => c.id === t.cat)!;
          return <div key={t.id} className={"row " + (current === t.id && !t.completed ? "current" : "")} draggable={!t.completed}
            onDragStart={e => { drag.current = t.id; e.dataTransfer.setData("text/plain", String(t.id)); }}
            onDragEnd={() => drag.current = undefined} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); drop(t); }}
            onContextMenu={e => { e.preventDefault(); start(t); }}>
            <GripVertical className="grip" size={12} />
            <button className="check" aria-label={(t.completed ? "撤销完成" : "完成待办") + "：" + t.title} onClick={() => change(x => complete(x, t), t.completed ? "已恢复任务" : "已完成任务")}>
              <span style={{ borderColor: c.color, background: t.completed ? c.color : "" }}>{t.completed && <Check size={12} />}</span></button>
            <button title={t.title + " · " + c.name} className={"task-title " + (expanded === t.id ? "full " : "") + (t.completed ? "finished" : "")}
              onClick={() => setExpanded(expanded === t.id ? 0 : t.id)} onDoubleClick={() => start(t)}>{t.title}</button>
            {t.pinned && <Pin size={12} />}{t.inbox && <Inbox size={13} />}
            {t.repeat !== "单次" && <span title={t.weekdays?.length ? "每周" + t.weekdays.map(i => weekNames[i]).join("、") : t.repeat}><Repeat size={13} /></span>}
            {!t.completed && <button className={"icon " + (current === t.id ? "selected" : "extra")} title="设为当前专注" onClick={() => focus(t)}><Target /></button>}
            <button title="编辑与更多" className="icon extra" onClick={() => start(t)}><MoreHorizontal /></button>
          </div>;
        })}
      </div>
      {done.length > 0 && <button className="sub left" onClick={() => change(x => ({ ...x, showCompleted: !x.showCompleted }))}>{s.showCompleted ? "收起" : "查看"}已完成 · {done.length}</button>}
    </>}
    {parsed && <div className="line hint"><span>将添加 {smart.date} {smart.time} {smart.repeat !== "单次" ? smart.repeat : ""} · {smart.title}</span><button type="button" title="保留原文" onClick={() => setIgnore(true)}><X size={14} /></button></div>}
    <form className="entry line wrap" onSubmit={add} {...input.inputEvents} onMouseDown={e => input.activateInput(e)}>
      <Categories s={s} cat={cat} set={id => { setCat(id); if (filter !== "inbox" && filter !== "all") setFilter(id); }} />
      <input ref={field} value={title} placeholder={filter === "inbox" ? "记到收集箱…" : "添加待办…"} onChange={e => { setTitle(e.target.value); setIgnore(false); }} />
      {!title && <button type="button" className="icon sub" title="粘贴为待办" onClick={async () => {
        try { await input.acquire(); setTitle(await navigator.clipboard.readText()); field.current?.focus(); } catch { notify("请在输入框按 Ctrl + V 粘贴"); }
      }}><ClipboardPaste /></button>}
      <Rules value={repeat} days={days} onChange={setRule} />
      <button title="添加待办" className="primary icon" disabled={!title.trim()}><Plus /></button>
    </form>
    {parsed && smart.date && <button className="sub left" onClick={openSchedule}>查看日程时间轴</button>}
  </>;
}
