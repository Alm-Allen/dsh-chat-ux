# 交接：dsh 0.2.1-alpha.1 适配

> **已归档（历史交接）**：本文记录 2026-10-03 对 dsh `0.2.1-alpha.1` 的那一轮适配，随后已被多轮兼容调整取代；相关旧版兜底不再保留。正文是当时的结论，不是当前实现或支持范围。

> 给下一个会话读的。**代码改动已落地并构建**（未提交）。这一份记的是**版本边界、核对手法、逐面结论、未决项与验证口径**——那些不在仓库里、或者下次 dsh 更新还会用到的东西。
> 主文档：[文件变更行](<../业务/文件变更行.md>)；同类文档：[交接：折叠适配](<../开发/交接-折叠适配.md>)、[交接：共存性能](<交接-共存性能.md>)。

## 一、版本边界

| | 值 |
|---|---|
| 插件最后一次核验时的 dsh | `0.2.0-rc.2`（也是桌面 App 里装的那一份） |
| 这一轮的目标 | `dsh-v0.2.1-alpha.1` = 提交 `5badb15009`，2026-10-03 |
| 两者之间的提交数 | 266 |

**dsh 源码仓库（`../deepseek-harness`）的工作树停在 2026-09-29 的 `alm` 分支，不是 α.1 的内容。**
所以核对一律走 git 引用，不切分支、不 checkout：

```powershell
git show dsh-v0.2.1-alpha.1:packages/client/ui-tool/src/client/contract/slots.ts
git diff dsh-v0.2.0-rc.2 dsh-v0.2.1-alpha.1 -- packages/client/ui-chat/src
git grep -n "data-streaming" dsh-v0.2.1-alpha.1 -- packages/client
```

## 二、核对手法（这次新加的两条，值得固化成流程）

前两条是老办法，后两条是这一轮补的——它们能在**半小时内**给出「要不要动」的结论：

1. **属性集合对比**（老办法）：两版客户端里所有 `data-*` 属性名各自去重，做集合差。
   ```powershell
   git grep -h -o -E "data-[a-z-]+" dsh-v0.2.0-rc.2      -- packages/client packages/extensions | Sort-Object -Unique
   git grep -h -o -E "data-[a-z-]+" dsh-v0.2.1-alpha.1   -- packages/client packages/extensions | Sort-Object -Unique
   ```
2. **属性归属文件是否变过**：对插件依赖的每个归属文件跑 `git diff --numstat`。**没出现在清单里 = 完全没变**，这是最强的证据（比读 diff 快得多）。
3. **设计令牌集合对比**（这一轮新加）：插件大量引用 `--dsw-*` / `--dsh-*`，令牌改名同样静默失效。
   ```powershell
   git grep -h -o -E "\-\-(dsw|dsh|ds)-[a-z0-9-]+" dsh-v0.2.1-alpha.1 | Sort-Object -Unique
   ```
4. **座位契约的声明文件**：`packages/client/ui-*/src/client/contract/slots.ts` 是 owner props 的权威。改座位形状一定先改它。

## 三、逐面结论

### 属性面：只差一个，且插件没用到

rc.2 有 482 个、α.1 有 489 个。

- **被移除**：`data-composer-stats` → 拆成 `data-composer-dock` + `data-composer-stat`（composer dock 座位从一条 `id: 'stats'` 变成 `activity`(order 0) 与 `usage`(order 1)，`StatsPills.tsx` 也拆成 `ActivityPill` / `UsagePill`）。**插件不引用这三个里的任何一个。**
- **新增**：`data-composer-dock`、`data-composer-stat`、`data-document-frontmatter`、`data-page-input`、`data-plugin-source`、`data-restored-tab`、`data-retention-parity`、`data-shell-bottom`。
- **插件依赖的全部仍在**：`data-chat-flow` / `data-chat-flow-key` / `data-chat-following-tail` / `data-conversation-scroll` / `data-variant` / `data-state` / `data-streaming` / `data-shimmer` / `data-step-process` / `data-step-process-body` / `data-step-process-content` / `data-group-expanded-mode` / `data-process-activity` / `data-turn-process` / `data-turn-process-member` / `data-turn-trigger` / `data-disclosure-row` / `data-expanded` / `data-composer-seat` / `data-composer-card` / `data-composer-input` / `data-lexical-editor` / `data-input-scroll` / `data-queue-dock` / `data-submission-echo` / `data-question-key`。

**值语义也核过**：`FOLLOW_THRESHOLD` 仍是 24（插件的 `FOLLOW_THRESHOLD_PX = 25` 仍对）；`data-streaming={streaming || undefined}` 与 `data-shimmer={active || undefined}`（在即真）未变；`data-chat-following-tail` 仍挂在 `ChatView` 的 `.root` 上；`data-composer-seat` 仍在 `ConversationContent.tsx` 的 `.composerSeat` 上。

### 令牌面：只差一个，且插件没用

被移除的只有 `--dsw-alias-state-warning-primary`；插件引用的 23 个全部仍在。

### 归属文件：这些**完全没变**

`TurnProcessNodeView.tsx`、`ReasoningRow.tsx`、`ChatView.tsx`、`use-process-scroll.ts`、`use-chat-viewport.ts`、`AssistantMarkdown.tsx`、`MessageItem.tsx`、`DisclosureRow.tsx`、`TextShimmer.tsx`、`ComposerContentEditable.tsx`、`DraftEditor.tsx`、`InputBar.tsx`（2 行）、`config-form.ts`、`chat-settings.ts`、`transcript-view.ts`。

**过程组的渲染层整块没动**——`data-step-process` 那一套结构、`hidden="until-found"` 的用法、`data-group-expanded-mode` 的判档语义都与 rc.2 相同。变的是**节点构建层**（`conversation-nodes/*`），不是渲染层。

### 平台契约：稳

- `plugins.bundle.config` 座位仍在（keyed、`scope: 'root'`、按 bundle 包名，owner props 仍是 `PluginConfigViewProps = { view: 'summary' | 'page', form?: ConfigPageForm }`）。
- `ConfigForm` 的形状（`getSnapshot` / `subscribe` / `set` / `unset`，快照里的 `status` / `value` / `user` / `base` / `revision` / `writable` / `mode`）未变——`ui-settings/src/client/config-form.ts` **零 diff**。
- `window.__DSH_BOOT__` 仍在（`entries[].id` / `rev`）。
- vendor 升到 cordis `4.0.5-alpha.1`、schemastery `3.18.5-alpha.1`；插件的 peer `^4.0.4` / dep `^3.18.4` 仍覆盖。
- 插件元数据规则变了（subpath 插件改用 `<specifier>/icon`、拒绝解析到构建输出的导出）——插件是 **package root** 的 bundle，不受影响。

### 座位声明面：变了，但插件不受影响

`tool.call.toolview` 的声明删掉了 `hookContext` 与 `inject`（`UseToolCallArgumentsPartial` / `ToolCallHookContext` / `ToolCallInjected` 三个类型全删）；owner props 新增顶层 `phase: 'preparing' | 'start' | 'result'` 与 `block.args: ToolArgs`；`ToolResultNode` 新增必填 `name` 与 `args`；`ToolCallHead` 新增 `args`。

插件注册只用 `{name, key, priority, locale}`，且读的字段（`argsRaw` / `call` / `meta` / `content` / `isError` / `error` / `parentCallId` / `phase` / `kind`）**全部保留**——所以这一处是「可增补」而不是「要迁移」。

顺带一条：`slots.inject` 的回调现在**可以是生成器**（`function* ()` + 多个 `yield`），平台内部已这么写（`ui-chat/src/client/apply.ts`、`ui-tool/.../details-row.tsx`）。插件的普通回调返回一个组合 dispose 仍然兼容。

### 真正要动的一处：文件变更行

两条，都写在 [文件变更行](<../业务/文件变更行.md>) 里了：

1. **删掉沙箱升级判据。** 内置在 α.1 里不再调 `validEscalationFields`（`c74f39b4dc`，该函数已从 `raw-tool-call.ts` 删除），理由是「它取决于会话沙箱模式、只有 Host 知道，而被拒的调用本来就会以错误结果结算」（`fce0a41da8`）。插件复刻着旧判据，会误杀合法行。
2. **准备态显示路径与输入大小。** 内置的 `file-mutation-row.tsx` 改成单组件覆盖三个阶段，新增 `contentKilobytes()` 从 `block.args` 读内容字段的解码长度，用 `summarySuffix` 显示 `tool.preparing.content`（文案就是 `{kilobytes}KB`）。插件遮蔽了该座位，所以这一段的信息要自己补。

顺带对齐的一处：内置 `ToolRow` 的 `running` 判据是 `state === 'running' || state === 'preparing'`（准备态也扫光），插件原来只认 `'running'`。

## 四、还需要实测的（预期无回归，但没有环境就没法收口）

α.1 **尚未在本地跑起来**（工作树停在 09-29、桌面 App 装的是 rc.2），所以下面五项只有结论没有读数：

| # | dsh 侧的变化 | 为什么可能影响插件 |
|---|---|---|
| E1 | `AppFrame.module.css` 的网格从 `grid-template-rows: 100%` 改成 `minmax(0, 1fr) auto`，新增 `shell.bottom` 座位；删掉 `[data-windows-titlebar] .handle` 与 `.windows .frame` 的 `grid-template-rows` | 空置时底部行高度为 0，但发送动效的替身依赖输入卡片在视口中的绝对位置与 `data-phase="hero"` 皮肤（皮肤规则仍在 `ConversationRoot.module.css`），要实测起飞轨迹 |
| E2 | `QueueDock.tsx` 的行内编辑框从本地 `QueueEditor` 换成 primitives 的 `InlineEditor` | 插入符动效的 textarea 兜底走 `[data-composer-seat] textarea`。**`InlineEditor` 仍渲染 `<textarea>`**，选择器仍命中；实测排队行编辑时的插入符 |
| E3 | 输入区草稿：`hub.ts` 在 shell 创建时 `setDraft(readConversationDraft(...))`；`facade.ts` 的 `bindMirror` → `bindDraftPersistence`（镜像从纯文本变成语义文档 `DraftSnapshot`） | 发送动效在**清空草稿之前**量起点；挂载时机变了，实测「提交后起飞」仍对、排队回显与快捷键提交仍不飞 |
| E4 | `process-activity.ts` 的 `liveToolDetail` 改走参数视图（旧版在准备态返回工具名，新版可能返回空串或更早给出细节） | 组头标签替换按组头 `textContent` 里的 `' · '` 切分（`process-fold.ts` 的 `DETAIL_SEPARATOR`）。逻辑仍成立，但要实测准备态组头文本与流光 |
| E5 | `event-registry.ts` 的路由表重构（`match` 支持事件类型表）、`assembler.ts` / `location-index.ts` 的装配调整 | 插件不注册会话节点，只读渲染结果；确认流块插入时机（token 淡入与跟随的触发）未变 |

## 五、验证口径

1. 把 dsh 升到 `0.2.1-alpha.1`（桌面 App 的 profile 形态见 [本地与云端切换](<../开发/本地与云端切换.md>)），或直接用源码 `pnpm dsh web`。
2. 前端改动：`npm run build` + `Ctrl+F5`；host 半区改动要重启 dsh。控制台的 `[dsh-chat-ux] client half loaded {rev}` 变了才算拿到新产物。
3. 属性核验（同 [交接：折叠适配](<../开发/交接-折叠适配.md>) 第三节）：
   ```powershell
   rg -a "data-process-activity" "C:\App\DeepSeek Harness\resources\app.asar"
   ```
4. 这一轮要盯的读数：`run_code` 派发 write / edit 的那一行，**准备态**就该有路径与 `nKB`，派发后有 `+n -m`；带沙箱升级字段的行与内置一致地画 diff。

## 六、未决项

- **E1–E5 全部待实测**（没有 α.1 环境）。
- `str_replace_editor`：内置的 `diff-card-model` 会处理它，但它**没有自己的 toolview**（走 Generic）。插件只遮蔽 `edit` / `write` 两个 key，所以这个工具的行仍归内置。要不要一起接管，取决于读者会不会在 PTC / SDK 场景里看到它——未决。
- α 版会继续变：这一轮的结论按 tag `dsh-v0.2.1-alpha.1` 记，下一版重跑第二节那四条即可。
