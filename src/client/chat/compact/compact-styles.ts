/** 只改变简洁档的流程排版。消息和过程组仍由原生渲染器持有。 */
export const COMPACT_ATTRIBUTE = "data-chat-ux-compact"
// 该标记的选择器形式
export const COMPACT_SELECTOR = `[${COMPACT_ATTRIBUTE}]`
// 简洁档切换时派发的文档事件，让原生折叠模块重新收敛
export const COMPACT_MODE_EVENT = "dsh-chat-ux-compact-change"
export const COMPACT_FLOW_ATTRIBUTE = "data-chat-ux-compact-flow"
export const COMPACT_BODY_ATTRIBUTE = "data-chat-ux-compact-body"
export const COMPACT_HEAD_ATTRIBUTE = "data-chat-ux-compact-head"
export const COMPACT_MOTION_ATTRIBUTE = "data-chat-ux-compact-motion"
export const COMPACT_TIMER_ATTRIBUTE = "data-chat-ux-compact-timer"
export const COMPACT_SCROLL_UP_ATTRIBUTE = "data-chat-ux-compact-scroll-up"
export const COMPACT_SCROLL_DOWN_ATTRIBUTE = "data-chat-ux-compact-scroll-down"
export const ONLY_THINKING_SELECTOR = '[data-chat-group-key]:has([data-chat-group-part="reasoning"]):not(:has([data-step-process-content] > [data-chat-flow-key]:not([data-chat-group-part="reasoning"])))'

/**
 * 元素是否处在简洁档标记内；折叠模块据此让开原生自动开合。
 */
export function isInsideCompact(element: Element): boolean {
    return element.closest(COMPACT_SELECTOR) !== null
}

/**
 * 把毫秒格式化为简洁档耗时：不足一分钟只写秒，超过一分钟写分和秒。
 * 文案与宿主 duration.compactSeconds / compactMinutes 的中英文一致。
 */
export function formatCompactElapsed(elapsedMs: number, chinese: boolean): string {
    const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000))
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    if (minutes > 0) return chinese ? `${minutes}分${seconds}秒` : `${minutes}m${seconds}s`
    return chinese ? `${seconds}秒` : `${seconds}s`
}

// 原生轮次耗时按钮在主文档，运行时和分段标题在投影层，两者共用思考行的字号。
const HEADER_TYPE = `
  font-size: max(11px, calc(var(--dsh-content-font-size, 14px) - 2px));
  color: var(--dsw-alias-label-tertiary, #80838b);
`

export const COMPACT_SHELL_CSS = `
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [slot^="dsh-title-"] button[data-turn-process] {
  ${HEADER_TYPE}
  border-bottom: none;
}

/* 只有成功接上轮次头后才把底部状态让给它，保留宿主的无障碍播报。 */
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [data-chat-running] {
  position: absolute !important;
  width: 1px;
  height: 1px;
  margin: 0 !important;
  overflow: hidden;
  clip-path: inset(50%);
}

html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [data-chat-running] > :not([role="status"]) {
  display: none !important;
}

/* 同段共用一根纵向滚动条，不再套第二个限高的步骤组。 */
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [slot^="dsh-body-"] [data-step-process-body] {
  max-height: none;
  overflow: visible;
  scrollbar-gutter: auto;
  mask-image: none;
}

/* 简洁档只保留轮次层的组头；原生过程组不再叠加自己的组头，组体始终直接展开 */
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [slot^="dsh-body-"][data-step-process] > div:has(> button[data-process-activity]) {
  display: none;
}
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [slot^="dsh-body-"] [data-step-process-body][hidden] {
  display: block !important;
  content-visibility: visible !important;
}

html[data-chat-ux-compact] [data-chat-ux-compact-flow] > [data-chat-steering-batch="start"] {
  --dsh-chat-flow-gap: 16px;
}

/* 单纯思考不独占一行；工具摘要及其原生开关仍可用。 */
html[data-chat-ux-compact] [data-chat-ux-compact-flow] > ${ONLY_THINKING_SELECTOR} {
  display: none !important;
}
/* 简洁档完全不展示思考；历史展开也不会露出思考正文 */
html[data-chat-ux-compact] [data-variant="think"],
html[data-chat-ux-compact] [data-chat-group-part="reasoning"] {
  display: none !important;
}

/* 组内首个成员若是被隐藏的思考，去掉下一项为它预留的顶部间隔 */
html[data-chat-ux-compact] [data-step-process-content] > [data-chat-group-part="reasoning"]:first-child + [data-chat-flow-key] {
  margin-top: 0 !important;
}
`

// 仅注入聊天流的投影层，避免被宿主的行距、按钮和折叠样式影响。
export const COMPACT_SECTION_CSS = `
section { display: contents; }
[hidden]:not([hidden="until-found"]) { display: none !important; }
[data-chat-ux-compact-head] {
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
  gap: 6px;
  margin: 16px 0 0;
  box-sizing: border-box;
  min-height: 33px;
  padding: 4px 0;
  border: 0;
  background: none;
  font: inherit;
  ${HEADER_TYPE}
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  cursor: pointer;
  text-align: left;
  user-select: none;
}
[data-chat-ux-compact-head]::after {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  margin-inline: 3px;
  border: solid currentColor;
  border-width: 0 1px 1px 0;
  transform: rotate(-45deg);
}
[data-chat-ux-compact-head][aria-expanded="true"]::after { transform: rotate(45deg); }
[data-chat-ux-compact-head][data-live]:not(:hover):not(:focus-visible)::after { display: none; }
[data-chat-ux-compact-motion] {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
}
[data-chat-ux-compact-timer] {
  flex: none;
  padding-left: 8px;
  color: var(--dsw-alias-label-tertiary, #80838b);
  font-family: var(--ds-font-family-code);
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
}
[data-chat-ux-compact-body] {
  min-width: 0;
  max-height: min(400px, 50vh);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: auto;
  scrollbar-gutter: stable;
  overflow-anchor: none;
}
[data-chat-ux-compact-body][hidden="until-found"] { height: 0; overflow: clip; }
/* 沿用宿主过程组的滚动边缘淡出，只在内容还能往对应方向滚动时出现。 */
[data-chat-ux-compact-body][${COMPACT_SCROLL_UP_ATTRIBUTE}] {
  mask-image: linear-gradient(to bottom, transparent 0, #000 24px, #000 100%);
}
[data-chat-ux-compact-body][${COMPACT_SCROLL_DOWN_ATTRIBUTE}] {
  mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 24px), transparent 100%);
}
[data-chat-ux-compact-body][${COMPACT_SCROLL_UP_ATTRIBUTE}][${COMPACT_SCROLL_DOWN_ATTRIBUTE}] {
  mask-image: linear-gradient(
    to bottom,
    transparent 0,
    #000 24px,
    #000 calc(100% - 24px),
    transparent 100%
  );
}
[data-chat-ux-compact-body] > div { display: flex; flex-direction: column; min-width: 0; }
slot::slotted([slot^="dsh-body-"]) { flex: none; min-width: 0; }

/* 全局滚动条伪元素规则不穿透投影层。沿用宿主的主题色、轨道间距和宽度。 */
@supports not selector(::-webkit-scrollbar) {
  [data-chat-ux-compact-body] {
    scrollbar-width: thin;
    scrollbar-color: var(--dsh-scrollbar-thumb) transparent;
  }
}
[data-chat-ux-compact-body]::-webkit-scrollbar {
  width: var(--dsh-scrollbar-width, 5px);
  height: var(--dsh-scrollbar-width, 5px);
}
[data-chat-ux-compact-body]::-webkit-scrollbar-track {
  margin-block: var(--dsh-scrollbar-track-margin, 0px);
  background: transparent;
}
[data-chat-ux-compact-body]::-webkit-scrollbar-thumb {
  border: var(--dsh-scrollbar-thumb-border, 0px) solid transparent;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsh-scrollbar-thumb);
  background-clip: content-box;
}
@media (hover: hover) {
  [data-chat-ux-compact-body]::-webkit-scrollbar-thumb:hover {
    background-color: var(--dsh-scrollbar-thumb-hover);
  }
}
[data-chat-ux-compact-body]::-webkit-scrollbar-corner { background: transparent; }
`
