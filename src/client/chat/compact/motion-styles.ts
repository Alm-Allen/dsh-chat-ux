/** 图集只移动两层，不逐帧绘制圆点，也不为每个点创建合成层。 */
import {whale} from "./whale"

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

export const COMPACT_MOTION_CSS = `
/* 简洁组头的粒子鲸鱼图标与有界单行文字 */
[${A.icon}] {
  --dsh-chat-ux-compact-blue: var(--dsw-static-deepseek-450, rgb(86, 134, 254));
  overflow: hidden;
  contain: paint;
  display: block;
  flex: none;
  width: 20px;
  height: 20px;
  margin-inline-end: 8px;
}

:host-context(body[data-ds-dark-theme]) [${A.icon}] {
  --dsh-chat-ux-compact-blue: var(--dsw-static-deepseek-400, rgb(122, 170, 255));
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
  --dsh-chat-ux-compact-text: var(--dsw-alias-label-secondary, #505968);
  position: relative;
  display: block;
  flex: 1 1 0%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  color: var(--dsh-chat-ux-compact-text);
  -webkit-font-smoothing: antialiased;
}

:host-context(body[data-ds-dark-theme]) [${A.line}] {
  --dsh-chat-ux-compact-text: var(--dsw-alias-label-secondary, #b8c1cf);
}

/* 思考退到辅助文字层级，不改变文件名、工具提示、计时或回复正文。 */
[${A.line}][${A.thinking}] {
  font-size: max(11px, calc(var(--dsh-content-font-size, 14px) - 2px));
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
  display: block;
  white-space: nowrap;
  animation: dsh-chat-ux-compact-enter ${COMPACT_KEY_ENTER_MS}ms cubic-bezier(0.22, 0.72, 0.24, 1) both;
}

[${A.content}][${A.instant}] {
  animation: none;
}

[${A.ghost}] {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: max-content;
  max-width: none;
  white-space: nowrap;
  pointer-events: none;
  animation: dsh-chat-ux-compact-leave ${COMPACT_KEY_LEAVE_MS}ms cubic-bezier(0.22, 0.72, 0.24, 1) both;
}

[${A.count}] {
  display: inline-flex;
  flex: none;
  align-items: baseline;
  gap: 6px;
  margin-inline-start: 8px;
  white-space: nowrap;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 2px);
  font-variant-numeric: tabular-nums;
}

[${A.added}] {
  color: var(--dsw-alias-file-diff-added-marker, #1f8a5b);
}

[${A.removed}] {
  color: var(--dsw-alias-file-diff-deleted-marker, #c94141);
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
