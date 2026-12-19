# 流体云开发与版本交付

**每次版本迭代都必须把可恢复的代码推送到 GitHub，并核验远端提交。** 功能版、修复版、界面调整和版本号未变的修订版都适用。连续开发多版时逐版提交、推送、核验。每次交付前检查有无遗漏的本轮改动。

## 开始前

1. 在仓库根目录运行 `git status --short --branch`、`git remote -v` 和 `git branch -avv`。确认当前分支、未提交改动和上次交付提交。保留用户的其他修改。
2. 指定仓库为 [leoyoung06/simplest-fluid-cloud-todo](https://github.com/leoyoung06/simplest-fluid-cloud-todo)。核对 `origin` 的推送地址，获取远端分支信息。发现上次交付仍仅存在于本机，先核查并补推已获授权的内容。
3. 沿用当前开发分支或用户指定的分支。新迭代需要独立分支时，从最新已核验的项目提交创建。保留 `main`，除非用户明确要求更新。不要强推、覆盖远端历史或丢弃本地改动。

## 仓库整理

当前分支只保留本版运行、构建、测试、使用和维护所需的文件。旧版工程和交付件通过已有分支、标签或提交追溯。清理前先核实可恢复的副本，保护唯一的源码、构建依赖及用户改动。临时输出、日志和本地备份不得入库。已获准公开的最新程序包放在分支根目录，下载链接放在 README 标题下方，注明安装或解压运行方式。每次交付前检查重复文件、过期说明和失效链接。

## 每版提交

1. 运行与改动相关的测试和构建，记录版本、变更、已验证项及未验证项。使用独立测试数据，保护用户存档。
2. 检查从干净检出能否重建该版本。纳入本轮源码、依赖锁文件、资源、构建配置、测试和必要说明。若缺少原始源码或依赖外部模板，写明恢复范围和重建方法。仅有安装包无法替代源码备份。
3. 按路径暂存本轮文件，检查 `git diff --cached --stat`、`git diff --cached --check` 和实际差异。检查未跟踪文件及即将推送的历史，防止漏交代码或夹带其他内容。提交信息注明版本或修订内容。
4. 仓库公开。排除密钥、令牌、签名凭据、个人存档、用户备份、调试日志和无关文件。仅上传明确允许公开的程序包。推送开发分支与创建标签、发布 Release、签名更新分别处理。

## 推送与核验

提交后立即推送到 GitHub 同名分支。在 PowerShell 中执行以下步骤，先确认目标分支符合本轮要求。

```powershell
$branch = git branch --show-current
if ($LASTEXITCODE -ne 0 -or !$branch) { throw '需要先确定开发分支' }
$local = git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw '无法读取本地提交' }
$ref = "refs/heads/$branch"
git push --set-upstream origin "HEAD:$ref"
if ($LASTEXITCODE -ne 0) { throw '推送失败，尚未完成同步' }
$line = git ls-remote --exit-code --heads origin $ref
if ($LASTEXITCODE -ne 0 -or !$line) { throw '远端分支未核验' }
$remote = ($line -split '\s+')[0]
if ($local -ne $remote) { throw '远端提交与本地不一致' }
git status --short --branch
Write-Output "已核验 $branch $local"
```

- 交付时给出版本、分支、可点击的 GitHub 提交链接、测试结果和遗留问题。只有远端完整提交号与本地一致，且本轮交付文件均已提交，才能报告同步完成。后续若再改动交付文件，重新提交并核验。
- 网络、权限或分支冲突阻塞时，查明原因并在授权范围内重试。仍无法推送时保留提交，另存经 `git bundle verify` 验证的本地备份，明确标记「待推送」或「远端未核验」，说明阻塞原因和恢复位置。下一次开工优先处理。

## 1.3 恢复分支

`recovery/v1.3-categories` 的 1.3 分类修订版位于 [recovery-1.3](https://github.com/leoyoung06/simplest-fluid-cloud-todo/blob/e1c820dd0b42bf7eed1f1b09036ab493a7b6b92d/recovery-1.3/README.md)。旧版工程、安装包和教程保存在 [v0.6.0](https://github.com/leoyoung06/simplest-fluid-cloud-todo/tree/v0.6.0)。1.3 目前依赖保留的原生程序模板，完整 TypeScript 和 Rust 源码尚未找回。后续如找回原工程，先保存并核验其独立备份，再迁移改动。
