# FluidCloud Todo · Windows 流体云每日待办

基于 **Tauri v2 + React + TypeScript + Tailwind CSS** 的 Windows 桌面顶部流体云待办与自动循环番茄钟。

## 核心特性
- **极简微缝态**：平时与专注中仅保留顶部居中微缝，不显示任何时间数字，零干扰。
- **自动循环番茄钟**：专注结束自动弹出休息提醒胶囊，休息结束自动收缩回微缝并进入下一轮。
- **每周专注周报**：内置 7 天柱状分布图，每日凌晨 04:00 自动结转未完成待办。
- **Win32 原生悬浮层**：动态 `WS_EX_TRANSPARENT` 点击穿透、`WS_EX_NOACTIVATE` 无焦点抢占、全屏应用自动隐身。

## 本地运行与打包（Windows 10/11）
1. 安装前置环境：Node.js 18+、Rust (rustup)、Visual Studio C++ Build Tools。
2. 安装依赖并启动开发预览：
```bash
npm install
npm run tauri dev
```
3. 构建 Windows 安装包（`.exe`）：
```bash
npm run tauri build
```
