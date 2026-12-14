# 流体云 1.3.0 分类修订版

[下载 Windows x64 压缩包](./FluidCloud-v1.3.0-categories-x64.zip) · [校验值](./SHA256SUMS.txt) · [操作说明](./使用说明.md)

![四类待办和底部分类选择框](./preview.png)

## 怎样使用

先在旧版「设置 → 更新 → 本地数据与备份」导出存档，再从托盘退出旧版。把压缩包解压到单独的文件夹并运行其中的 fluid-cloud-todo.exe。它沿用 1.3.0 的存档位置和应用标识，不要同时运行两份。保留旧版目录，便于退出分类版后切回。解压运行不会替换原有快捷方式或自启动路径。

- 选「全部」查看所有分类。点「核心」「紧急」「日常」「杂项」筛选清单，新增任务自动选用当前分类。
- 在「全部」下可直接在输入框左侧选择分类。初次打开默认「核心」，连续录入沿用所选分类。
- 双击或右击任务可改分类，点「保存」生效。在筛选视图中改类后，列表会切到新分类。原有任务沿用已保存的类别，旧版统一保存成「核心」的任务需要手动调整。
- 分类筛选只影响待办列表，当前专注和计时保持原状。

## 这份备份包含什么

原 1.3.0 的完整 TypeScript、Rust 工程及中间提交目前缺失。此分支保留仓库根目录的 0.6.0 代码和历史。本目录单独维护从原机 1.3.0 程序恢复的前端及分类修改。根目录的 npm 项目仍然构建 0.6.0。

- original 下是从本机 1.3.0 提取的已编译 HTML、CSS 和 JavaScript。
- categories.mjs 与 categories.css 负责筛选、分类选择和显示。build.mjs 适配原有 React 组件，保留分类存储顺序及验证规则。
- 压缩包中的程序可作为重新构建的原生模板。脚本先核对模板，随后只更新副本中的两份静态资源和长度信息。版本号保持 1.3.0。没有更新签名和 GitHub Release。
- 不能用这份备份从头编译 1.3.0 的原生端。若找回原始工程，请先另行保存，再迁移分类修改。

## 重建与验证

在本目录使用 Node.js 22 或更高版本。测试另需 Python、Playwright 和 Chromium。每次选择新的解压目录，构建命令会拒绝覆盖已有的 out/fluid-cloud-todo.exe。

```powershell
Expand-Archive -LiteralPath .\FluidCloud-v1.3.0-categories-x64.zip -DestinationPath .\out\template
node build.mjs .\out\template\fluid-cloud-todo.exe
Get-FileHash .\out\fluid-cloud-todo.exe
python test_categories.py
```

只调试界面时运行 `node build.mjs` 和 `python test_categories.py` 即可。自动测试使用独立 Chromium 上下文和模拟任务，覆盖分类筛选、添加、保存、取消、完成、撤销、重新加载及旧版分类自定义。未在用户的真实存档中运行修订版，Windows 托盘、全局快捷键和原生存档读写尚未实机验证。
