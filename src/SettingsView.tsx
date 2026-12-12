import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AppStoreData, Preferences, SkinId } from "./types";
import { parseStore } from "./utils/storeRecovery";
import type { Shared } from "./Tasks";

async function backup(s: AppStoreData) {
  const payload = JSON.stringify(s, null, 2);
  if ("__TAURI_INTERNALS__" in window) return invoke<string>("export_backup", { payload });
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "流体云-" + Date.now() + ".json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "已请求下载，请确认文件已保存";
}
export default function SettingsView({ s, change, input, notify, onRestore }: Shared & { onRestore: () => void; }) {
  const p = s.settings;
  const [monitors, setMonitors] = useState<string[]>([]);
  const [startup, setStartup] = useState<boolean>();
  const [pending, setPending] = useState<AppStoreData | null>(null);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    invoke<string[]>("monitors").then(setMonitors).catch(() => { });
    invoke<boolean>("startup", { enabled: null }).then(setStartup).catch(() => { });
  }, []);
  function update(patch: Partial<Preferences>) {
    change(x => ({ ...x, settings: { ...x.settings, ...patch } }));
  }
  const toggle = (label: string, key: keyof Preferences) => <label>{label}<input type="checkbox" checked={!!p[key]} onChange={() => update({ [key]: !p[key] })} /></label>;
  const number = (label: string, key: keyof Preferences, min: number, max: number) => <label>{label}
    <input type="number" key={String(p[key])} min={min} max={max} defaultValue={Number(p[key])}
      onBlur={e => {
        const n = Math.max(min, Math.min(max, Math.round(+e.target.value)));
        if (e.target.value) update({ [key]: n });
        else e.target.value = String(p[key]);
      }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>;
  async function restore() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await backup(s);
      change(() => pending);
      onRestore(); notify("已恢复，原数据已请求备份");
    } catch { notify("无法备份原数据，已取消恢复"); }
    finally { setBusy(false); }
  }
  return <form className="settings cloud-scroll" {...input.inputEvents} onSubmit={e => e.preventDefault()} onMouseDown={e => input.activateInput(e)}>
    <h3>专注与休息</h3>
    <div className="line">
      {[[15, 3], [25, 5], [50, 10]].map(([focus, rest]) => <button key={focus} aria-pressed={p.focus === focus && p.rest === rest} onClick={() => update({ focus, rest })}>{focus} / {rest} 分钟</button>)}
    </div>
    <p>时长从下一阶段生效</p>
    <div className="pairs">{number("专注（分）", "focus", 1, 180)}{number("休息（分）", "rest", 1, 60)}
      {number("长休息（分）", "longRest", 1, 90)}{number("间隔轮数", "longEvery", 0, 12)}</div>
    <p>间隔轮数为 0 时关闭长休息</p>
    <label>休息结束自动开始专注<input type="checkbox" checked={s.autoCycle} onChange={() => change(x => ({ ...x, autoCycle: !x.autoCycle }))} /></label>
    {toggle("休息时展开提示", "popout")}{toggle("锁屏或睡眠时暂停", "pauseOnLock")}
    <label>阶段提示音<input type="checkbox" checked={s.soundEnabled} onChange={() => change(x => ({ ...x, soundEnabled: !x.soundEnabled }))} /></label>
    <label>音量 {p.volume}%<input type="range" value={p.volume} onChange={e => update({ volume: +e.target.value })} /></label>
    {toggle("全屏时静音", "muteFullscreen")}
    <h3>外观</h3>
    <label>主题<select value={p.followSystem ? "system" : s.skin} onChange={e => {
      const v = e.target.value; change(x => ({ ...x, skin: v === "system" ? x.skin : v as SkinId, settings: { ...x.settings, followSystem: v === "system", opacity: v === "win11-glass" ? 82 : 96 } }));
    }}><option value="system">跟随系统</option><option value="dark-fluid">深色流体</option><option value="win11-glass">半透明玻璃</option><option value="light-cloud">浅色云朵</option></select></label>
    <label>强调色<input type="color" value={p.accent} onChange={e => update({ accent: e.target.value })} /></label>
    <label>不透明度 {p.opacity}%<input type="range" min="65" max="100" value={p.opacity} onChange={e => update({ opacity: +e.target.value })} /></label>
    {toggle("界面动画", "motion")}{toggle("悬停预览", "preview")}
    {number("离开后收起延时（毫秒）", "delay", 100, 3000)}
    <h3>桌面</h3>
    <label>登录 Windows 时启动<input type="checkbox" disabled={startup === undefined} checked={!!startup} onChange={e => {
      invoke<boolean>("startup", { enabled: e.target.checked }).then(setStartup).catch(() => notify("开机启动设置失败"));
    }} /></label>
    {toggle("同屏全屏时隐藏", "avoidFullscreen")}
    <label>显示器<select value={p.monitor} onChange={e => update({ monitor: e.target.value })}>
      <option value="">主显示器</option>{monitors.map((m, i) => <option key={m} value={m}>显示器 {i + 1} · {m}</option>)}</select></label>
    <h3>任务和日程</h3>
    {toggle("识别中文日期和重复规则", "smartDates")}{toggle("当天日程自动加入待办", "autoAdd")}
    {number("每日结转时间（整点）", "rollover", 0, 12)}
    {number("每周专注目标（分钟）", "weeklyGoal", 1, 10080)}
    <p>分类名称与颜色</p>
    <div className="pairs">{p.categories.map(c => {
      function edit(name: string, color: string) { update({ categories: p.categories.map(a => a.id === c.id ? { ...a, name, color } : a) }); }
      return <label key={c.id}><input type="text" aria-label={c.id + "名称"} maxLength={4} defaultValue={c.name} onBlur={e => {
        const n = e.target.value.trim() || c.name; e.target.value = n; edit(n, c.color);
      }} /><input type="color" aria-label={c.name + "颜色"} value={c.color} onChange={e => edit(c.name, e.target.value)} /></label>;
    })}</div>
    <h3>本地数据</h3>
    <div className="line">
      <button onClick={() => backup(s).then(setPath).catch(() => notify("导出失败，请检查下载目录"))}>导出备份</button>
      <button onClick={() => file.current?.click()}>恢复备份</button>
      <input ref={file} type="file" hidden accept=".json" onChange={async e => {
        const f = e.target.files?.[0]; if (!f) return; e.target.value = ""; setPending(null);
        try {
          const data = parseStore(await f.text());
          if (!data) throw Error(); setPending(data);
        } catch { notify("无效的流体云备份，未更改任何数据"); }
      }} />
    </div>
    <p>{path || "恢复将替换当前数据，操作前会先备份至下载目录。"}</p>
    {pending && <div className="editor">替换为 {pending.todos.length} 项待办、{pending.schedules.length} 项日程、{pending.history.length} 条完成记录？
      <div className="line"><button disabled={busy} onClick={() => setPending(null)}>取消</button><button className="primary" disabled={busy} onClick={restore}>备份并恢复</button></div></div>}
    <h3>快捷键 · v0.6.0</h3>
    <p>Ctrl + Alt + 空格 快速添加<br />Ctrl + Alt + Shift + 空格 从剪贴板添加<br />Ctrl + 1 / 2 / 3 切换页面 · Ctrl + Enter 暂停或继续<br />Ctrl + Z 撤销 · Esc 退出编辑或收起</p>
  </form>;
}
