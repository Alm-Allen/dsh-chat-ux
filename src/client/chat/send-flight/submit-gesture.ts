/**
 * 发送气泡的提交手势判定。
 *
 * dsh 0.4.1-alpha.2 的展开输入框里普通 Enter 只换行，Ctrl/Cmd+Enter 才发送；收起时两种 Enter 都发送。
 * 只有真正会走 dsh 提交的按键和发送按钮才该抓发送气泡的起点：IME、长按重复、修饰键组合和按钮焦点都要排除。
 * 这里只判断候选，是否真的提交仍由 send-flight 的回显观察确认。
 */

/** 一次按键里参与 dsh 提交判定的字段。 */
export interface ComposerSubmitKeyEvent {
    readonly key: string
    readonly altKey?: boolean
    readonly ctrlKey?: boolean
    readonly metaKey?: boolean
    readonly shiftKey?: boolean
    readonly isComposing?: boolean
    readonly repeat?: boolean
    readonly keyCode?: number
    getModifierState?(name: string): boolean
}

// 普通 Enter 在收起态发送、展开态换行；Ctrl/Cmd+Enter 在两种状态下都发送。
// 带 Alt、AltGraph、Ctrl 与 Cmd 同按或 Shift 的 Enter 交给应用快捷键，不在这里抓快照。
export function isComposerSubmitEnter(event: ComposerSubmitKeyEvent, expanded: boolean): boolean {
    if (event.key !== "Enter") return false
    if (event.isComposing === true || event.keyCode === 229) return false
    if (event.repeat === true) return false
    if (event.altKey === true || event.getModifierState?.("AltGraph") === true) return false
    if (event.shiftKey === true) return false
    if (event.ctrlKey === true && event.metaKey === true) return false
    if (event.ctrlKey === true || event.metaKey === true) return true
    return !expanded
}

/** 能当发送按钮按的元素形状；真实节点是 HTMLButtonElement。 */
export interface ComposerSubmitButtonLike {
    readonly disabled?: boolean
    getAttribute(name: string): string | null
}

// dsh 的主发送按钮始终带 aria-busy（未发送时为 "false"），展开按钮、命令菜单等按钮都没有。
export function isComposerSubmitButton(button: ComposerSubmitButtonLike | null): boolean {
    if (button === null || button.disabled === true) return false
    return button.getAttribute("aria-busy") !== null
}
