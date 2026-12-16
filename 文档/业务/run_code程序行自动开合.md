# run_code 程序行自动开合

> 文中路径均相对仓库根目录。收敛在 `src/client/chat/fold/program-fold.ts`，与思考行、过程组共用 `fold-observers.ts` 的观察者和 `src/client/chat/motion/scheduler.ts` 的 `auto-fold`（layout）作用域；自动点击走 `fold-glide.ts` 的高度动画。

新版 dsh 的 `ProgramCallRow` 把 `run_code` 派发的子调用收进一个程序行：根节点是 `[data-program-call="run_code"]`，`data-state` 取 `preparing` / `running` / `ok` / `error` / `stopped`。程序行自己的开合控件是内部的 `[data-disclosure-row][data-expandable]`，开合状态看它的 `aria-expanded`；`cua_run_code` 不在这条路上。

**这一处归卡片上的「自动开合」开关**（字段 `autoFold`，默认开；与思考行、过程组同一个开关）。它由 `index.tsx` 的 `syncAutoFold` 与另外两块一起装、一起卸：`installProgramFold` 的 `dispose()` 置 `disposed`、清掉 `drainTimer` 与队列、撤掉 click/keydown 监听。开关关掉后程序行保留当下的开合状态，不再自己动。程序行头部的 `×N` 蓝色数字轮不属于这个开关，见[数字轮](<数字轮.md>)。

## 规则

| 阶段 | 动作 |
|---|---|
| `preparing` | 还没有开合控件，不排队；准备态页面加载时也不会被记成跑过 |
| `running` | 记下这一行本次真的见过 `running`（`seenRunning` WeakSet）；`aria-expanded="false"` 时自动展开，已经是展开态就不动 |
| `ok` | 只有 `aria-expanded="true"` 且 `seenRunning` 有这一行才自动收起；历史里本来就开着、本次从未跑过的 `ok` 行不动 |
| `error` / `stopped` | 不主动动它：原来开着的保持展开，原来收着的保持收着 |

`seenRunning` 按元素记（同一行会经历多个阶段）；`syncPrograms` 或 `drain` 任一次见到 `running` 就记上。`preparing`、`error`、`stopped` 以及其它阶段不会进队列。`aria-expanded` 不在时（「完全展开」档的 `programCallsOpen` 会令 `collapsible` 为假，`DisclosureRow` 不写 `data-expandable`、也不写它）就跳过这一行。

**读者仍然拥有这一行。** `document` 的捕获监听（`click`、`keydown`）在不是 `isProgrammaticToggle()` 的事件里，从 `event.target` 起沿着嵌套的程序行一路往上，给每个外层都记下当时 `data-state` 的阶段到 `touchedPhaseMap`：同一个阶段内本插件不再动这一行，阶段一变就重新判断。点过程序行本身或其中任意子行都算；一次点击落在嵌套程序行里，外层也会被记成读者动过。

**不会因为一次没生效的点击反复重试。** `attemptedPhaseMap` 记「这个阶段已经试过一次」；一次点击没引起状态变化，同一阶段后续的扫描就不再点。到达目标状态、阶段不再是 `running`/`ok` 时会清掉记号，所以 `useDisclosure` 被 turn reset 复位、或从「完全展开」切回标准／详细档后，同一个 `running` 阶段仍能再次自动展开。

**观察者与其他两块共用。** `createFoldWatch` 的第三个锚点是 `[data-program-call="run_code"]`，没有新增 observer。`WATCHED_ATTRIBUTES` 里有 `data-state`、`aria-expanded`，也有 `data-chat-motion`：从「完全展开」切回标准／详细档、或 `useDisclosure` 被 turn reset 复位时，`data-state` 不变，只有 `aria-expanded` 会动；`data-chat-motion` 摘掉后也要重扫。每批变化一次 `motionScope.schedule(flushTouched)`，再由 `program.sync(programs)` 收。

## 队列与动画

自动点击不瞬时切换：`program-fold` 的 `syncPrograms` 只把碰到的 `running`/`ok` 行放进 `queuedPrograms`（Set 去重，保持插入顺序），再 `setTimeout(drain, 0)`。真正的 `drain()` 一次只接一行：

- 若共享的 `isFoldGlideBusy()` 还在忙，就 20 ms 后再试（`DRAIN_POLL_MS=20`）。它既看高度动画的 `foldBusyUntil`，也看展开意图等待 React 的 `pendingIntentUntil`；两个窗口由 `fold-glide` 维护，动画被主线程卡住拉长时也会跟着延长。
- 从队列头取一行，先重新确认它还在文档里、阶段、读者意图与 `aria-expanded` 都没变；满足条件才 `control.click()`，并在 `beginProgrammaticToggle()` / `endProgrammaticToggle()` 里执行。点击前记下 `document.activeElement`，点完 `focus({preventScroll:true})` 还原、若焦点留在控件上就 `blur()`。
- 点完立刻排一次 20 ms 后的 drain 并 return，不等 `await`；等 `isFoldGlideBusy()` 落回 `false` 才轮到下一行，避免第二个点击取消第一个 intent 或被 `shutting` 吞掉。队列清空、没有待办时不排队。卸载会清 `drainTimer` 与整个队列。

这一下走的是普通 click 捕获路径：折叠动画的 `onClick` 在 `isProgrammaticToggle()` 为真时作特例放行**思考行与程序行**（`target.closest(PROGRAM_CALL_SELECTOR)` 非空），所以程序行的自动展开、自动收起和读者点击一样走高度动画（`rollOpen` / `rollShut`）。程序化标记也保证 `program-fold` 自己的 `rememberReaderTouched` 不会把这下记成读者意图。系统 `prefers-reduced-motion: reduce` 时 `fold-glide` 的 `onClick`/`applyPendingOpen` 直接让开，退回 dsh 的瞬时开合，队列仍按空闲轮转。

**自动收起的重放 click 是已知边界。** 收起动画结束后 `fold-glide` 的 `replay()` 再 `control.click()`；那时 `isProgrammaticToggle()` 的计数已经落回 0，`rememberReaderTouched` 会把这一下记在当时的阶段上（`touchedPhaseMap`，包括嵌套外层）。此时本次收敛已走完，下一次阶段变化会重新判断，不该当成 bug。详见[折叠动画](<折叠动画.md>)。

## 相关源码与验证

- `src/client/chat/fold/program-fold.ts`：状态机、读者意图、`seenRunning`、`attemptedPhaseMap`、队列与 drain。
- `src/client/chat/fold/fold-glide.ts`：`isFoldGlideBusy()`、ROLL_MS=200 / VISIBLE_SHARE=0.9 的高度动画、afterFold 的跟随交还。
- `src/client/chat/fold/fold-observers.ts`：观察属性与第三锚点。
- 当前仓库没有 `program-fold` 的专门自动测试文件；`tests/follow.test.mjs` 与 `tests/motion.test.mjs` 只覆盖跟随数学与调度器。改完 `npm run build` 后 Ctrl+F5，在真实会话里看：运行时展开、成功后收起、出错/中断保持展开；多个程序行并发时应一行一行来；在 DSH 设置里切「完全展开」再切回，`aria-expanded` 复位后同一 `running` 行应重新展开。
