/**
 * 「工具行出现了」这条检测规则：一条 1 ms 的动画，只为让 animationstart 响一次。
 *
 * 两帧都写 opacity: 1，所以画面上什么都不变；是 1 ms 而不是 0，是因为零时长的动画根本不会开始、
 * 也就不会派发事件。
 * 整条规则收在门控属性下（挂在 documentElement 上，见 call-appeared.ts），开关关着时一条都不命中；
 * 作用域再收一层到聊天列，聊天区以外的元素在样式匹配时被祖先过滤直接跳过，流式期间只对新节点匹配
 */
import {CALL_ROW_SELECTOR, CHAT_FLOW_SELECTOR, PROCESS_CONTENT_SELECTOR, THINK_ROW_SELECTOR} from "../../dom-contract"

// 门控属性：在，就说明这一处在工作；关掉时摘掉它，检测规则一次都不跑
export const APPEAR_ATTRIBUTE = "data-dsh-chat-ux-follow"

// 检测动画的名字，监听那一侧按它过滤 animationstart
export const APPEAR_PROBE_NAME = "dsh-chat-ux-appear"

// 检测主聊天列挂载、工具调用行和思考行出现
export const FOLLOW_PROBE_CSS = `
/* 探针是挂载信号，减少动效时也必须保留 */
@keyframes ${APPEAR_PROBE_NAME} {
  from { opacity: 1; }
  to { opacity: 1; }
}

[${APPEAR_ATTRIBUTE}] ${CHAT_FLOW_SELECTOR}:not(${PROCESS_CONTENT_SELECTOR}),
[${APPEAR_ATTRIBUTE}] ${CHAT_FLOW_SELECTOR} ${CALL_ROW_SELECTOR},
[${APPEAR_ATTRIBUTE}] ${CHAT_FLOW_SELECTOR} ${THINK_ROW_SELECTOR} {
  animation: ${APPEAR_PROBE_NAME} 1ms linear;
}
`
