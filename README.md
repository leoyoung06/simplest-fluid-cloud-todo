# 流体云 1.4.0 · 专注版

Windows x64 开发分支。[使用说明](使用说明.md) · [1.3 原生模板](https://raw.githubusercontent.com/leoyoung06/simplest-fluid-cloud-todo/e1c820dd0b42bf7eed1f1b09036ab493a7b6b92d/FluidCloud-v1.3.0-categories-x64.zip) · [模板恢复说明](https://github.com/leoyoung06/simplest-fluid-cloud-todo/blob/e1c820dd0b42bf7eed1f1b09036ab493a7b6b92d/recovery-1.3/README.md)

主面板提供待办、日程和周报。开始专注后收起清单，提前完成会暂停并保留剩余时间。Ctrl + Alt + Shift + 空格可随时把想法存进随手记。此分支仅提供重建源码与测试，未上传 1.4 安装包或发布更新。

## 重建 Windows 程序

需要 Node.js 22 或以上、TypeScript 5.4.5、Python 3.11 或以上、Playwright、Chromium 和 openpyxl。安装向导需要 NSIS 3.13。以下 PowerShell 命令在干净检出的仓库根目录执行。

```powershell
New-Item -ItemType Directory -Path out
Invoke-WebRequest 'https://raw.githubusercontent.com/leoyoung06/simplest-fluid-cloud-todo/e1c820dd0b42bf7eed1f1b09036ab493a7b6b92d/FluidCloud-v1.3.0-categories-x64.zip' -OutFile out/template.zip
if ((Get-FileHash out/template.zip).Hash -ne 'b6c23437514c9994386b4fcf64d1bc6536d716af6ae5809ef7011d8406dfb524') { throw '模板不匹配' }
Expand-Archive -LiteralPath out/template.zip -DestinationPath out/template
npm ci --ignore-scripts
npm run build
python -m pip install playwright openpyxl
python -m playwright install chromium
npm test
makensis.exe installer.nsi
```

构建产物为 `out/fluid-cloud-todo.exe` 和 `out/FluidCloud-v1.4.0-focus-setup.exe`。离线开发可将环境变量 `FC_TYPESCRIPT` 指向本地同版本 TypeScript 模块。测试全部使用模拟数据，截图和临时备份只写入 out。运行测试后执行 `python guide.py` 可生成离线图解。

## 维护说明

- `model.js` 负责日程、重复、计时记账和周报。`panel.jsx`、`panel.css` 负责界面、Excel 与 Markdown 导出。
- `build.mjs` 验证已发布的 1.3 分类版模板哈希，从中复用 React、Tauri 通信、计时循环、存档校验、窗口位置和鼠标区域处理。它拼接新前端并检查压缩资源大小，输出新副本。完整 Rust 工程仍缺失，无法从头重编原生层。安装向导和界面标为 1.4.0，内部程序的 Windows 文件版本仍为 1.3.0。
- 沿用 v12 存档。未完成的未来任务保存到 schedules，到期后通过 scheduleId 与待办关联。新增 planDate、seriesFrom、repeatHandled 和每日专注余秒 tails 字段。旧版统计无法补回原来没有记录的时间。回退前请分别备份。
- 测试覆盖 Chromium 中的界面、模拟桌面事件和存档计算。Windows 多屏、鼠标穿透、系统热键、WebView2 下载及真实磁盘读写需要在独立测试账户验证。没有签名安装包或应用内更新。
