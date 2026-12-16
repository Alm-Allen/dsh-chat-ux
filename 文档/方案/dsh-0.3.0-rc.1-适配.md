# dsh 0.3.0-rc.1 适配（历史适配记录）

> **状态：历史适配方案，不是当前版本说明。** 本文对应 dsh `0.3.0-rc.1`：第一至三节是 2026-12-12 的程序行适配，第四节起是 2026-12-13 对会话面板、模型菜单等的补充。`0.4.2` 已对照 `0.3.0-rc.2` 复核，插件依赖的宿主属性、令牌、座位、平台模块导出面与客户端加载契约都没有变化，代码无需改动。当前包是 `0.4.6`；Node 要求 `^24.22.3 || >=26.13.1`、React / react-dom peer `^19.3.1`（见 [package.json](../../package.json)）。文中「本轮」「当前」均指撰写当时，是否仍对应当前实现要以源码为准。

> 对应 dsh tag `dsh-v0.3.0-rc.1`。这一版新增 `ProgramCallRow`，把 `run_code` 派发的 PTC 子调用收进程序行。
> 行为设计见 [过程组自动开合](../业务/过程组自动开合.md)，动画见 [折叠动画](../业务/折叠动画.md)，文件子行的可见性见 [文件变更行](../业务/文件变更行.md)。

## 一、新 DOM 契约

| 面 | 值 |
|---|---|
| 程序行根 | `[data-program-call="run_code"]`；`cua_run_code` 是另一条工具，不认 |
| 阶段 | 根上的 `data-state`：`preparing` / `running` / `ok` / `error` / `stopped` |
| 开合控件 | 程序行内部的 `[data-disclosure-row][data-expandable]`；整行就是按钮 |
| 开合状态 | 控件上的 `aria-expanded` |
| 展开体 | `DisclosureRow` 的 header 之后那个兄弟；收起时子调用整块卸掉 |

## 二、插件改动

- 新增 `program-fold`：`running` 自动展开；`ok` 只有本次见过 `running` 才收起；`preparing`、`error`、`stopped` 不动；「完全展开」档没有 `data-expandable`，跳过。
- 共用原有一个 `fold-observers`，程序行是第三组锚点；没有新增 observer。`aria-expanded` 进入观察属性，覆盖切档与 `useDisclosure` reset。
- 自动点击走 `fold-glide` 的高度动画。多个程序行由 `program-fold` 串行排队，等 `isFoldGlideBusy()` 空闲再点下一行。
- 新增 `pendingIntentUntil`：展开点击后到 React 挂上展开体之间也算忙，避免队列在 intent 还没落地时点下一行。

## 三、程序行验证与未验证

- 实现完成后 `npm run typecheck`、`npm run build`、`git diff --check` 均通过。
- 未在真实 DSH Web GUI 里肉眼验证开合动画、贴底跟随与多程序行连续收敛的时序；自动收起的重放点击会被读者意图监听读到，但阶段动作已完成，记录见[折叠动画](../业务/折叠动画.md)。

## 四、会话面板与模型菜单

2026-12-13 对照 dsh `bb6cdc3826`。以下路径相对 chat-ux 的 `src/client/chat/`。宿主更新后，优先复核下面几处。

### 任务进展

- `timeline/timeline-section.tsx` 在 `conversation.session.panel.section` 注册 `chat-ux-timeline`，默认顺序 150。按当前会话的 `timeline.activeTreeId` 选择任务树，缺少活动树时显示 `todos`。两者都没有时返回空。已有树但任务为空时保留树名和操作。
- `timeline/task-progress.ts` 按同级权重递归分配份额，排除撤销项。父节点取子树的进度，未完成时预留最后 0.01%。小数位和分段读取 `timeline-experimental`。进行中和阻塞分支默认展开，手动选择优先。清单状态按会话和树隔离。
- `timeline/timeline-styles.ts` 只隐藏 `conversation.input.dock` 内的 `section[data-current-tree]` 和 `[data-testid="todo-panel"]`。面板可见性不参与判断。整个插槽还承载队列，不能一起隐藏。
- 树名只转发给同一 `[data-conversation-scroll]` 下的原生任务条。草稿删除沿用原生按钮，通过关闭图标和 `aria-label` 定位。草稿期间观察输入区座位，同步按钮挂载、禁用和失败提示。核对宿主的 `TaskDock.tsx`、`TodoPanel.tsx` 及图标 ID。

### 进展报告

- `timeline/report-section.tsx` 独立注册 `chat-ux-reports`，默认顺序 160。读取会话的 `timeline.reports`，仅展示 `source === "model"` 的报告。按覆盖结束时间降序，同一时间优先展示低层级。没有活动树也能查看报告。
- 摘要取第一条进展，最多三行。原生 `HoverCardGroup` 和 `HoverCard` 负责悬浮与移入浮层的过渡。列表和预览各自滚动。预览展示全部进展、待定事项和用户可协助的操作，正文按文本渲染。
- 与 `sidebar.right.pane.tab` 中的 `@deepseek-ai/dsh-timeline` 共用会话级 store。点击时保留 `details.tasks`，将 `details.timeline` 指向选中的报告，再调用 `sidebarRight.openTabIn(sessionId, "timeline")`。升级后对照宿主 `Panel.tsx` 和 `store.ts` 的详情栈结构。

### 智能体团队协作

- `team-toggle.tsx` 在 `conversation.input.model.options` 用同一 id `agent-team`、优先级 -1 替换摘要。沿用 `conversation.input.model.pane` 原生条目的语言包和按会话绑定的操作。开关显示 `agentTeam.enabled`，写入期间、菜单锁定或缺少 `modelSelection` 时禁用。两种子智能体身份判断都要保留。
- 若已使用过模型，关闭前先退出菜单，再调用原生 `requestDisableConfirmation`。其余操作通过 `selectTeamMode` 保存，失败交由菜单提示。核对宿主 `ui-agent-team` 的 `mount.ts` 和 `TeamModeToggle.tsx`。
- `native-entry.ts` 监听以上两个原生条目的注册变化。原生条目被替换或卸载时释放对应入口，目标插槽卸载时取消订阅。团队功能缺席时不注册开关，时间线缺席时普通待办仍能显示。

### 回归检查

1. 运行 `npm run typecheck`、`node --test tests/*.test.mjs`、`npm run build` 和 `git diff --check`。仓库测试覆盖进度计算与原生条目的加载顺序、替换和注销。
2. 在有任务树、只有待办和空会话间切换。检查面板折叠、关闭及浮层状态，保证输入区没有任务条或多余空行，消息队列仍可用。用测试草稿核对删除中禁用和失败重试。
3. 在同一会话打开旧报告，再从面板点树名。检查悬浮卡片能独立滚动、报告命中正确、返回后仍能打开当前树。切换会话后列表应回到新会话顶部。
4. 对照主会话和子智能体菜单。检查一级开关、说明、键盘操作，以及在已使用模型的会话里取消关闭后仍保持开启。

本轮桌面实测确认了任务树跳转、关闭面板后输入区无进展条、报告预览与跳转、一级开关显示。草稿失败重试和团队写入失败等分支在独立浏览器测试页验证，未操作真实会话中的草稿和协作设置。

## 程序行计数与输出速度

- `src/client/chat/program-count/` 在程序行的开合控件中识别 `×N`（一至六位数字）。DSH 没有为这段文字提供独立属性。升级后若计数变回普通文本，先核对乘号、位数和位置。深浅主题分别检查颜色，数字更新时复用现有数字轮。
- `conversation.composer.dock` 上的 `chat-ux-token-speed` 只订阅 `sessionStats`，不渲染控件。升级后检查 `decodeTokens` 和 `decodeMs` 是否仍按已结束步骤累计。缺少读数时按用户设置运行淡入。
