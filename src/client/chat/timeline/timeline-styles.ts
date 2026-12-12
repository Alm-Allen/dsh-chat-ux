export const TIMELINE_CSS = `
/* 保留时间线原生操作，面板关闭时也不在输入区展示任务。队列共用此插槽。 */
[data-slot="conversation.input.dock"] section[data-current-tree],
[data-slot="conversation.input.dock"] [data-testid="todo-panel"] {
  display: none !important;
}

[data-ux-timeline] {
  --active: var(--dsw-alias-state-business-primary, #4985ed);
  --done: var(--dsw-alias-state-success-primary, #21b968);
  --blocked: var(--dsw-alias-state-warn-primary, #db8723);
  --muted: var(--dsw-alias-label-secondary, currentColor);
  margin: 0 6px 6px;
  font-size: 13px;
  line-height: 20px;
}
[data-ux-timeline] button:not([hidden]), [data-ux-timeline] li:not(:has(> button)) {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 4px;
  min-width: 0;
}
[data-ux-timeline] button {
  width: 100%;
  background: none;
  border: 0;
  border-radius: 6px;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: start;
}
[data-ux-timeline] button:enabled:hover { background: var(--dsw-alias-interactive-bg-hover, #8882); }
[data-ux-timeline] button:disabled { opacity: .55; cursor: wait; }
[data-ux-timeline] [data-ux-remove] { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
[data-ux-timeline] svg { display: block; flex-shrink: 0; }
[data-ux-tree] > span:first-child, [data-ux-mark] + span {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-ux-timeline] [data-ux-tree] { font-weight: 500; }
[data-ux-tree] strong { font-weight: 500; font-variant-numeric: tabular-nums; }
[data-ux-timeline] [role="progressbar"] {
  display: flex;
  height: 5px;
  border-radius: 4px;
  overflow: hidden;
  background: var(--dsw-alias-border-l2, #8883);
  margin: 4px 4px 8px;
}
[data-ux-timeline] [data-part="done"] { background: var(--done); }
[data-ux-timeline] [data-part="active"] { background: var(--active); opacity: .65; }
[data-ux-timeline] [data-part="blocked"] { background: var(--blocked); }
@media (prefers-reduced-motion: no-preference) {
  [data-ux-timeline] [data-part] { transition: width 180ms ease-out; }
}
[data-ux-timeline] ul { margin: 0; padding: 0; list-style: none; }
[data-ux-timeline] > ul { max-height: 208px; overflow-y: auto; scrollbar-width: thin; }
[data-ux-timeline] li { color: var(--muted); }
[data-ux-timeline] li > ul { margin-inline-start: 10px; padding-inline-start: 5px; border-inline-start: 1px solid var(--dsw-alias-border-l2, #8883); }
[data-ux-mark], [data-ux-chevron] {
  display: grid;
  place-items: center;
  flex: 0 0 16px;
  height: 16px;
}
[data-ux-mark="pending"]::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  box-sizing: border-box;
  border: 1px solid currentColor;
}
[data-ux-mark="active"] + span { color: var(--dsw-alias-label-primary); font-weight: 500; }
[data-ux-mark="done"] { color: var(--done); }
[data-ux-mark="blocked"] { color: var(--blocked); }
[data-ux-timeline] p {
  margin: 5px 4px;
  color: var(--muted);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
[data-ux-blocked] { border-inline-start: 2px solid var(--blocked); padding-inline-start: 8px; }
[data-ux-blocked] b { display: block; }

[data-ux-reports], [data-ux-report-preview] {
  max-height: min(250px, 34vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
[data-ux-reports] { margin: 0 4px 4px; }
[data-ux-report] {
  display: block;
  width: 100%;
  padding: 7px 6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: start;
}
[data-ux-report]:is(:hover, :focus-visible) { background: var(--dsw-alias-interactive-bg-hover, #8882); }
[data-ux-range], [data-ux-counts], [data-ux-report-preview] time {
  display: flex;
  align-items: center;
  gap: 0 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
[data-ux-range] { justify-content: space-between; font-variant-numeric: tabular-nums; }
[data-ux-summary] {
  margin-top: 3px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
[data-ux-counts] { flex-wrap: wrap; }
[data-ux-counts] b { font-weight: 500; color: var(--dsw-alias-state-warn-primary, #db8723); }
div:has(> [data-ux-report-preview]) { width: min(400px, 100vw - 24px); }
[data-ux-report-preview] { max-height: min(460px, 65vh); padding-inline-end: 5px; }
[data-ux-report-preview] strong { display: block; margin-top: 10px; }
[data-ux-report-preview] ul { padding-inline-start: 18px; margin: 4px 0; list-style: disc; }
[data-ux-report-preview] li { white-space: pre-wrap; margin-block: 4px; }
`
