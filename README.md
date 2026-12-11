# FluidCloud Todo · Windows 流体云每日待办 (v0.2.0)

基于 **Tauri v2 + React + TypeScript + Tailwind CSS** 的 Windows 桌面顶部流体云待办与自动循环番茄钟。

## 快捷键

- 流体云运行时，在任意应用中按 `Ctrl + Alt + 空格`，即可打开「今日待办」并聚焦新增任务输入框。
- 快捷键被其他程序占用时，可右键点击系统托盘中的流体云图标，选择「打开流体云」。

## v0.2.0 工程加固项
- 修复 `windows 0.58` 中 `ScreenToClient` 属于 `Graphics::Gdi` 的导入路径，并内置完整 `src-tauri/icons/icon.ico` 及 PNG 图标。
- 增加 `tauri-plugin-single-instance` 单实例防多开、临时文件落盘 + `.bak` 备份替换、`localStorage` 与磁盘时间戳择新恢复，以及读盘完成前禁止写入保护。
- 修复 `WS_EX_NOACTIVATE` 下首次点击输入框无法激活焦点的问题（`onMouseDown` 先激活窗口并 `SetForegroundWindow` 再聚焦）。
- 全屏避让限定在同一显示器并排除桌面（`Progman`/`WorkerW`），隐身期间强制开启点击穿透。
- 番茄钟改用绝对时间戳防漂移 + 不可变记账防 React StrictMode 重复计数；所有跨日/工作日/每周结转与周报统一以凌晨 04:00 逻辑日及 ISO 周为准。
- 恢复时先校验磁盘和浏览器存档。两份旧存档都没有时间戳时优先恢复浏览器副本，原磁盘存档留存在 `store.json.legacy`。
- 写盘先刷新临时文件，再原子替换主文件。启动时会检查临时文件和有效备份，恢复中断前的最新有效存档。
- 任务编辑前先执行当天结转，并在 React 提交状态后按顺序写盘。专注周报按逻辑日所在的周一至周日统计。

## 本地运行与打包（Windows 10/11）
```bash
npm install
npm run tauri dev
npm run tauri build
```
