/**
 * run_code 程序行头部 ×N 的配色与数字轮接管样式
 *
 * 数量不是座位，dsh 只把它写成标题行里的一段文本；标记由 program-count-reel 写上去
 */
import {DARK_THEME_ATTRIBUTE, PROGRAM_CALL_SELECTOR} from "../../dom-contract"
import {REEL_HOST_CLASS, REEL_TAKEOVER_ATTRIBUTE, REEL_TEXT_CLASS} from "../reel/reel-styles"
import {PROGRAM_COUNT_DARK_COLOR, PROGRAM_COUNT_LIGHT_COLOR} from "./program-count-colors"

// 挂在被接管的数量文本上
export const PROGRAM_COUNT_ATTRIBUTE = "data-dsh-chat-ux-program-count"

// 挂在数量所在的 TextShimmer 内容层上：数字轮要相对它定位，原数量继续占宽
export const PROGRAM_COUNT_HOST_ATTRIBUTE = "data-dsh-chat-ux-program-count-host"

export const PROGRAM_COUNT_CSS = `
body {
  --dsh-chat-ux-program-count: ${PROGRAM_COUNT_LIGHT_COLOR};
}

body[${DARK_THEME_ATTRIBUTE}] {
  --dsh-chat-ux-program-count: ${PROGRAM_COUNT_DARK_COLOR};
}

/* 数量的原文本只藏视觉、保留占宽与无障碍文本：流光副本与真实行的宽度因此完全一致。
   不用 visibility: hidden，那会连读屏一起藏掉；数字轮自己标了 aria-hidden，读屏读的是这一截 */
${PROGRAM_CALL_SELECTOR} [${PROGRAM_COUNT_ATTRIBUTE}][${REEL_TAKEOVER_ATTRIBUTE}] {
  opacity: 0;
}

/* TextShimmer 活动时会把整段内容再画一份装饰副本；那份里的 ×N 只藏视觉、保留占位，
   否则它会和数字轮在同一格叠字，而 display: none 又会让副本里的描述整体左移、与真行错位。
   真实数量的 TextContent 没有这个属性 */
${PROGRAM_CALL_SELECTOR} [data-shimmer-text^="×"] {
  visibility: hidden;
}

/* 数字轮挂在数量原来的位置：数量留在文档流里占宽，数字轮绝对定位盖住它。
   left 由 program-count-reel 按数量的 offsetLeft 写进来，父级因此要成为定位上下文 */
${PROGRAM_CALL_SELECTOR} [${PROGRAM_COUNT_HOST_ATTRIBUTE}] {
  position: relative;
}

${PROGRAM_CALL_SELECTOR} .${REEL_HOST_CLASS} {
  position: absolute;
  top: 0;
  left: var(--dsh-chat-ux-program-count-left, 0px);
  display: inline-flex;
  align-items: center;
  flex: none;
  color: var(--dsh-chat-ux-program-count);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  font-variant-numeric: tabular-nums;
}

${PROGRAM_CALL_SELECTOR} .${REEL_HOST_CLASS} .${REEL_TEXT_CLASS} {
  --dsh-chat-ux-reel-cell: calc(24px + var(--dsh-content-font-delta, 0px));
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
}
`
