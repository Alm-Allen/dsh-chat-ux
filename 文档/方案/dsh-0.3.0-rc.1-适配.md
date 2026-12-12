# dsh 0.3.0-rc.1 适配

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

## 三、验证与未验证

- 实现完成后 `npm run typecheck`、`npm run build`、`git diff --check` 均通过。
- 未在真实 DSH Web GUI 里肉眼验证开合动画、贴底跟随与多程序行连续收敛的时序；自动收起的重放点击会被读者意图监听读到，但阶段动作已完成，记录见[折叠动画](../业务/折叠动画.md)。
