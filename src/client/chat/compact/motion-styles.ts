/** 图集只移动两层，不逐帧绘制圆点，也不为每个点创建合成层。 */
import {whale} from "./whale"
import {REEL_CELL_CLASS, REEL_CSS, REEL_STATIC_CLASS, REEL_TEXT_CLASS, REEL_WAS_CLASS} from "../reel/reel-styles"

export const COMPACT_ATTRIBUTE = {
    icon: "data-chat-ux-compact-icon",
    line: "data-chat-ux-compact-line",
    track: "data-chat-ux-compact-track",
    content: "data-chat-ux-compact-content",
    rows: "data-chat-ux-compact-rows",
    sheet: "data-chat-ux-compact-sheet",
    paused: "data-chat-ux-compact-paused",
    still: "data-chat-ux-compact-still",
    thinking: "data-chat-ux-compact-thinking",
    ghost: "data-chat-ux-compact-ghost",
    count: "data-chat-ux-compact-count",
    added: "data-chat-ux-compact-add",
    removed: "data-chat-ux-compact-del",
    overflow: "data-chat-ux-compact-overflow",
    snap: "data-chat-ux-compact-snap",
    instant: "data-chat-ux-compact-instant",
} as const;

export const COMPACT_LINE_FADE_PX = 12;
export const COMPACT_LINE_TAIL_CLEARANCE_PX = 14;
export const COMPACT_KEY_ENTER_MS = 200;
export const COMPACT_KEY_LEAVE_MS = COMPACT_KEY_ENTER_MS;
export const COMPACT_GHOST_MS = 220;
export const COMPACT_SNAP_MS = 220;
export const COMPACT_BURST_MS = 180;

const A = COMPACT_ATTRIBUTE;

// 组头在影子树中，文档的数字轮样式不会穿透。字号、行高和基线补偿同文件编辑行。
export const COMPACT_COUNT_CSS = REEL_CSS + `
[${A.count}] {
  position: relative;
  top: 0.5px;
  display: inline-flex;
  flex: none;
  align-items: baseline;
  gap: 6px;
  margin-inline-start: 8px;
  white-space: nowrap;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 2px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  font-variant-numeric: tabular-nums;
}

[${A.count}] > span,
[${A.count}] .${REEL_TEXT_CLASS} {
  display: flex;
  align-items: baseline;
  font-size: inherit;
  --dsh-chat-ux-reel-cell: calc(24px + var(--dsh-content-font-delta, 0px));
  --dsh-chat-ux-reel-rise: 4px;
}

[${A.count}] .${REEL_STATIC_CLASS} { margin-inline-end: 0.25em; }
[${A.count}] .${REEL_CELL_CLASS} { will-change: auto; }

/* 退场是静态快照，只随整行上滑，不重播数字轮，也不叠出上一位。 */
[${A.ghost}] .${REEL_CELL_CLASS} { animation: none; }
[${A.ghost}] .${REEL_WAS_CLASS} { display: none; }

[${A.added}] {
  color: var(--dsw-alias-file-diff-added-marker, #1f8a5b);
}

[${A.removed}] {
  color: var(--dsw-alias-file-diff-deleted-marker, #c94141);
}
`

export const COMPACT_MOTION_CSS = `
/* 简洁组头的粒子鲸鱼图标与有界单行文字 */
[${A.icon}] {
  --dsh-chat-ux-compact-blue: var(--dsw-static-deepseek-450, rgb(86, 134, 254));
  --dsh-chat-ux-compact-glow: rgb(86 134 254 / 50%);
  overflow: hidden;
  contain: paint;
  display: block;
  flex: none;
  width: ${whale.ICON_SIZE_PX}px;
  height: ${whale.ICON_SIZE_PX}px;
  margin-inline-end: 8px;
  filter:
    drop-shadow(0 0 1px var(--dsh-chat-ux-compact-glow))
    drop-shadow(0 0 3px var(--dsh-chat-ux-compact-glow));
}

:host-context(body[data-ds-dark-theme]) [${A.icon}] {
  --dsh-chat-ux-compact-blue: var(--dsw-static-deepseek-400, rgb(122, 170, 255));
  --dsh-chat-ux-compact-glow: rgb(122 170 255 / 42%);
}

[${A.rows}] {
  display: block;
  width: 100%;
  height: ${whale.ICON_ROWS * 100}%;
  animation: dsh-chat-ux-compact-y ${whale.ICON_CYCLE_MS}ms steps(${whale.ICON_ROWS}, end) infinite;
}

[${A.sheet}], [${A.still}] {
  display: block;
  width: 100%;
  height: 100%;
  background-color: var(--dsh-chat-ux-compact-blue);
  mask-size: 100% 100%;
  mask-repeat: no-repeat;
}

[${A.sheet}] {
  width: ${whale.ICON_COLUMNS * 100}%;
  animation: dsh-chat-ux-compact-x ${whale.ICON_CYCLE_MS / whale.ICON_ROWS}ms steps(${whale.ICON_COLUMNS}, end) infinite;
}

[${A.paused}] [${A.rows}], [${A.paused}] [${A.sheet}] {
  animation-play-state: paused;
}

@keyframes dsh-chat-ux-compact-x {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(-100%, 0, 0); }
}

@keyframes dsh-chat-ux-compact-y {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(0, -100%, 0); }
}

/* 文字只占剩余宽度，单行裁切，不把组头撑宽；颜色使用宿主正文令牌，浅深两套都保持足够对比度 */
[${A.line}] {
  position: relative;
  display: block;
  flex: 1 1 0%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  -webkit-font-smoothing: antialiased;
}

/* 思考退到辅助文字层级，不改变文件名、工具提示、计时或回复正文。 */
[${A.thinking}] {
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary, #80838b);
}

/* 只有溢出才出两端渐隐；末尾额外留出一小段清晰区，最新几个字不会被右侧遮罩吃掉 */
[${A.line}][${A.overflow}="true"] {
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 ${COMPACT_LINE_FADE_PX}px, #000 calc(100% - ${COMPACT_LINE_FADE_PX}px), transparent 100%);
  mask-image: linear-gradient(to right, transparent 0, #000 ${COMPACT_LINE_FADE_PX}px, #000 calc(100% - ${COMPACT_LINE_FADE_PX}px), transparent 100%);
}

[${A.track}] {
  display: block;
  width: max-content;
  max-width: none;
  white-space: nowrap;
  transform: translateX(0px);
  transition: transform 180ms cubic-bezier(0.22, 0.72, 0.24, 1);
}

[${A.track}][${A.snap}] {
  transition: none;
}

[${A.content}] {
  display: flex;
  align-items: center;
  white-space: nowrap;
  animation: dsh-chat-ux-compact-enter var(--dsh-chat-ux-line-duration, ${COMPACT_KEY_ENTER_MS}ms) var(--dsh-chat-ux-line-easing, cubic-bezier(0.22, 0.72, 0.24, 1)) both;
}

[${A.content}][${A.instant}] {
  animation: none;
}

[${A.ghost}] {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  width: max-content;
  max-width: none;
  white-space: nowrap;
  pointer-events: none;
  animation: dsh-chat-ux-compact-leave var(--dsh-chat-ux-line-duration, ${COMPACT_KEY_LEAVE_MS}ms) var(--dsh-chat-ux-line-easing, cubic-bezier(0.22, 0.72, 0.24, 1)) both;
}

@keyframes dsh-chat-ux-compact-enter {
  from { translate: 0 100%; }
  to { translate: 0 0; }
}

@keyframes dsh-chat-ux-compact-leave {
  from { translate: 0 0; }
  to { translate: 0 -100%; }
}

@media (prefers-reduced-motion: reduce) {
  [${A.track}] {
    transition: none;
  }

  [${A.content}],
  [${A.rows}],
  [${A.sheet}],
  [${A.ghost}] {
    animation: none;
  }

  [${A.ghost}] {
    display: none;
  }
}
`;
