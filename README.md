> **[流体云 1.3.0 分类修订版与恢复代码](./recovery-1.3/)**
> 这个分支的 1.3.0 文件位于 recovery-1.3 目录，包含「核心、紧急、日常、杂项」筛选和新增分类。原生端依赖保留的程序模板。下面是原仓库 0.6.0 的说明。

# 流体云 FluidCloud Todo

Windows 桌面顶部的待办清单和番茄钟。鼠标移到屏幕顶部预览当前任务，向下拉开面板，随手安排今天的事。

**v0.6.0 · Windows 10 / 11 x64**

[下载安装包（2.12 MiB）](https://github.com/leoyoung06/simplest-fluid-cloud-todo/raw/main/downloads/FluidCloud-v0.6.0-x64-setup.exe) · [在线图解教程](docs/Guide.md) · [下载教程 PDF](https://github.com/leoyoung06/simplest-fluid-cloud-todo/raw/main/docs/FluidCloud-v0.6.0-Guide.pdf) · [SHA-256 校验值](downloads/SHA256SUMS.txt)

<img src="docs/guide/peek.png" width="512" alt="流体云悬停预览，显示当前任务、专注倒计时和完成进度">

## 第一次使用

1. 如果旧版正在运行，先从系统托盘退出。安装后按 `Ctrl + Alt + 空格` 打开「今日待办」。
2. 输入第一件任务，按 Enter 保存。鼠标移到任务上，点靶心，再点「开始」。
3. 试试输入「明天下午三点开会」，核对识别结果后按 Enter，到「日程」查看。

[跟着七组截图练习](docs/Guide.md) · [完整快捷键、备份与设置说明](使用说明.md)

## 本版功能

- 双击编辑、拖动排序、置顶、延期、删除撤销、收集箱和指定星期重复。
- 专注和休息时长可调，支持自由专注、长休息、循环和锁屏暂停。
- 日程可在指定时间提醒，支持到期加入待办。提醒需保持软件运行。
- 在周报和月报中回顾专注时长、分类分布和完成记录。任务完成历史从升级后开始记录。
- 支持三套外观、自定义分类、多显示器、临时隐藏和本地 JSON 备份。

沿用 v0.2.0 的本地存档目录。首次使用新版后，建议进入设置导出备份。备份含个人信息，请保存在私人设备上。

## 开发与验证

应用基于 Tauri v2、React、TypeScript 与 Tailwind CSS。Windows 构建需要 Rust、MSVC、WebView2 和 Node.js。运行前端测试时请使用支持 `--experimental-strip-types` 的 Node.js 版本。

```powershell
npm ci
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run tauri dev
npm run tauri build -- --bundles nsis
```

如需验证界面，在构建前端后运行 `python -B tests/browser.py`。需已安装 Python Playwright 和 Chrome，可用 `CHROME_PATH` 指定可执行文件位置。测试使用独立的示例数据。

[版本记录](版本迭代.md)
