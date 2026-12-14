# 1.3 分类修订版的恢复与构建

原 1.3.0 的完整 TypeScript、Rust 工程及中间提交目前缺失。这里维护从原机 1.3.0 程序恢复的前端和分类修改。重新构建 Windows 程序需要[仓库根目录的压缩包](../FluidCloud-v1.3.0-categories-x64.zip)。

- original 下是从本机 1.3.0 提取的已编译 HTML、CSS 和 JavaScript。
- categories.mjs 与 categories.css 负责筛选、分类选择和显示。build.mjs 适配原有 React 组件，保留分类存储顺序及验证规则。
- 压缩包中的程序可作为重新构建的原生模板。脚本先核对模板，随后只更新副本中的两份静态资源和长度信息。版本号保持 1.3.0。本版通过 [GitHub Release](https://github.com/leoyoung06/simplest-fluid-cloud-todo/releases/tag/v1.3.0) 提供手动下载，未提供应用内更新签名。
- 不能用这份备份从头编译 1.3.0 的原生端。若找回原始工程，请先另行保存，再迁移分类修改。

## 重建与验证

在本目录使用 Node.js 22 或更高版本。测试另需 Python、Playwright 和 Chromium。每次选择新的解压目录，构建命令会拒绝覆盖已有的 out/fluid-cloud-todo.exe。

```powershell
Expand-Archive -LiteralPath ..\FluidCloud-v1.3.0-categories-x64.zip -DestinationPath .\out\template
node build.mjs .\out\template\fluid-cloud-todo.exe
Get-FileHash .\out\fluid-cloud-todo.exe
python test_categories.py
```

只调试界面时运行 `node build.mjs` 和 `python test_categories.py` 即可。自动测试使用独立 Chromium 上下文和模拟任务，覆盖分类筛选、添加、保存、取消、完成、撤销、重新加载及旧版分类自定义。未在用户的真实存档中运行修订版，Windows 托盘、全局快捷键和原生存档读写尚未实机验证。

## 生成 Windows 安装向导

用上面的解压命令准备 `out\template`，比对其中程序的 SHA-256 与 [校验清单](SHA256SUMS.txt) 中的 `fluid-cloud-todo.exe` 一行。使用 NSIS 3.13 在本目录执行 `makensis.exe installer.nsi`，即可生成 `out\FluidCloud-v1.3.0-categories-setup.exe`。安装向导打包的是压缩包中的已验证程序。若前端有改动，请先更新压缩包及校验清单。

向导为当前用户安装到 `%LOCALAPPDATA%\Programs\FluidCloud-Todo-Categories`，创建桌面和开始菜单快捷方式。旧版安装和自启动设置保留。两个版本共用存档，请先导出备份并退出旧版。卸载分类版时保留存档。
