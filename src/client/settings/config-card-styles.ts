/**
 * 插件配置卡片的样式。
 *
 * 与 dsh-tools 的设置页同一套做法：顶部用原生 SegmentedTabs 分节，组标题在卡片外，
 * 组内是 DSH 原生圆角卡片，每一行撑满 58px、以半个像素的分隔线隔开。颜色全部取 --dsw-* 令牌，
 * 深浅色自动跟随；控件仍交给 ui-primitives 的 Switch 和 SegmentedControl
 *
 * 保持纯文本的理由与聊天区样式表相同：client bundle 单文件自包含，没有资源 URL
 */

// 卡片渲染的类名，带前缀所以不会和宿主页面的类名撞车（那一页用的是带 hash 的 CSS Modules 名，插件的样式表是普通的全局 CSS）
export const CARD_CLASS = {
    form: "dsh-chat-ux-card-form",
    tabs: "dsh-chat-ux-card-tabs",
    notice: "dsh-chat-ux-card-notice",
    group: "dsh-chat-ux-card-group",
    groupTitle: "dsh-chat-ux-card-group-title",
    groupCard: "dsh-chat-ux-card-group-card",
    row: "dsh-chat-ux-card-row",
    rowText: "dsh-chat-ux-card-row-text",
    label: "dsh-chat-ux-card-label",
    labelLine: "dsh-chat-ux-card-label-line",
    info: "dsh-chat-ux-card-info",
    badges: "dsh-chat-ux-card-badges",
    reset: "dsh-chat-ux-card-reset",
    hint: "dsh-chat-ux-card-hint",
    failed: "dsh-chat-ux-card-failed",
    segment: "dsh-chat-ux-card-segment",
} as const

// 每种颜色都来自主题令牌，所以卡片跟随深浅色切换，不需要第二套规则
export const CARD_CSS = `/* dsh-chat-ux —— 插件配置卡片 */
.${CARD_CLASS.form} {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  max-width: 780px;
  min-width: 0;
  padding: 4px 0 16px;
  color: var(--dsw-alias-label-primary);
}

.${CARD_CLASS.tabs} {
  max-width: 360px;
}

.${CARD_CLASS.notice} {
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

/* 组外小标题，卡内不画横贯的粗分隔：一个组是一张原生圆角卡片 */
.${CARD_CLASS.group} {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.${CARD_CLASS.groupTitle} {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 500;
  line-height: 22px;
}

.${CARD_CLASS.groupCard} {
  min-width: 0;
  padding: 0 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2));
}

.${CARD_CLASS.row} {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
  min-height: 58px;
  padding: 14px 0;
}

.${CARD_CLASS.row}:not(:last-child) {
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.${CARD_CLASS.rowText} {
  display: flex;
  flex: 1 1 200px;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.${CARD_CLASS.labelLine} {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  min-width: 0;
}

.${CARD_CLASS.label} {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
}

.${CARD_CLASS.info} {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: help;
}

.${CARD_CLASS.info}:hover {
  color: var(--dsw-alias-label-secondary);
}

.${CARD_CLASS.info}:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.${CARD_CLASS.badges} {
  display: inline-flex;
  align-items: center;
  gap: 4px 6px;
}

.${CARD_CLASS.reset} {
  padding: 1px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}

.${CARD_CLASS.reset}:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
}

.${CARD_CLASS.reset}:disabled {
  cursor: default;
}

.${CARD_CLASS.hint} {
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}

.${CARD_CLASS.failed} {
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

/* 分段控件由平台自己画（ui-primitives 的 SegmentedControl），这里只保证它不被左侧文字挤扁：
   它是这一行里唯一的控件，宽度该由它自己定 */
.${CARD_CLASS.segment} {
  flex: none;
}
`
