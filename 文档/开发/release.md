# 发布流程

本仓库通过 GitHub Actions 的 [Release 工作流](../../.github/workflows/release.yml) 在推送 `vX.Y.Z` 标签时创建 GitHub Release。工作流只从 `CHANGELOG.md` 截取对应版本正文并调用 `gh release create`，**不跑检查，也不发布 npm**；npm 包按文末步骤另行手动发布。日常约定见[发版与推送](<发版与推送.md>)。

## 准备与检查

1. 从最新 `main` 开始，`git status` 只应有本次要发布的改动；核对 `git remote -v` 的 `origin` 是 `Alm-Allen/dsh-chat-ux`，并且远程 main 是预期基线、目标标签不存在。
2. 按最小 semver 增量更新 `package.json` 的 `version`。本仓库不跟踪 `package-lock.json`，不要改被忽略的 `pnpm-lock.yaml`。
3. 在 `CHANGELOG.md` 顶部添加 `## [X.Y.Z] - YYYY-MM-DD` 条目，正文直接写给使用者看；工作流按标题里的版本号抽取这一段。同步中英文 README 的安装标签和受影响的业务/开发文档。
4. 全新克隆没有 `node_modules` 与 `scripts/wrap-client.cjs`，不要直接构建（`npm run build` 第一步会清空已提交的 `dist/`）。先按[本地开发](<本地开发.md>)备齐依赖。
5. 依次运行并通过：

```powershell
npm run typecheck
node --test tests/*.test.mjs
npm run build
npm pack --dry-run
git diff --check
```

`npm pack --dry-run` 的清单只应含 `dist`、`locale`、`cordis.patch.yml` 和包元数据。

## 提交、标签与推送

1. 代码（含已构建的 `dist/`）和测试单独提交，使用 `fix(...)` / `feat(...)` 等中文提交信息。
2. 版本号、CHANGELOG、README 和文档作为单独的 `chore(release): 发布 X.Y.Z` 提交；`git diff --cached --check` 通过后再提交。
3. 提交后从 HEAD 打 annotated tag，先推 main，再单独推这个标签；不要用 `git push --tags`。

```powershell
$version = node -p "require('./package.json').version"
$tag = "v$version"
git tag --list $tag
git ls-remote origin refs/heads/main "refs/tags/$tag"
git tag -a $tag -m "dsh-chat-ux $tag：..."
git push origin main
git push origin "refs/tags/$tag"
```

远端核对：`git ls-remote origin refs/heads/main "refs/tags/$tag" "refs/tags/$tag^{}"`，main 与标签应指向同一个发布提交。

## 核实 GitHub Release

推送的标签会触发 Release 工作流（`.github/workflows/release.yml` 只监听 `v[0-9]*` 标签的 push）。

```powershell
gh run list --workflow Release --commit $commit --limit 5 --json databaseId,status,conclusion,headSha,url
gh run watch <databaseId> --exit-status --interval 5
gh release view $tag --json name,tagName,isDraft,isPrerelease,url,publishedAt,body
```

工作流成功且 Release 不是草稿或预发布才算完成；正文应与 CHANGELOG 的该版本段落一致。失败时看该次运行日志并重跑同一运行，不要删除或移动已发布的标签，也不要并行手动执行 `gh release create`。

## 发布到 npm

GitHub Release 成功后再发布 npm，不在标签工作流里。确认当前 HEAD 就是该标签指向的提交、`package.json` 版本是 `X.Y.Z`，并且 `npm pack --dry-run` 清单正确。默认环境已有 Windows 用户级 `NPM_TOKEN`；读不到就请用户配置，不要自行寻找、输出或提交凭据。显式使用 npm 官方源：

```powershell
$token = [Environment]::GetEnvironmentVariable('NPM_TOKEN', 'User')
if (!$token) { throw '缺少 NPM_TOKEN' }
npm whoami --registry=https://registry.npmjs.org --//registry.npmjs.org/:_authToken=$token
npm publish --access public --registry=https://registry.npmjs.org --//registry.npmjs.org/:_authToken=$token
```

`npm publish` 返回成功即视为 npm 发布成功；npm 的审核与索引可能需要时间，不要用 `npm view` 轮询确认，命令失败时才排查错误。不要把 token 写进仓库、命令行记录或回复。
