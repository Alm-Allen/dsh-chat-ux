/**
 * 切会话后把上一会话留下的整轮展开收回到「已完成，用时…」控件。
 * 切会话会重建 ChatView，但 DSH 的 chatStore 按 session 保留手动展开状态；新会话的整轮控件
 * 仍可能带着 aria-expanded=true。这里只模拟点击已展开且可收起的控件，让历史轮次回到默认收起。
 */
import {
    CONVERSATION_CONTENT_SELECTOR, CONVERSATION_SESSION_ATTRIBUTE, CONVERSATION_SCROLL_SELECTOR,
} from "../../dom-contract"

const TURN_PROCESS_CONTROL_SELECTOR = "button[data-turn-process]"

export function shouldCollapseTurnProcessControl(control: Pick<HTMLButtonElement, "disabled" | "getAttribute">): boolean {
    return !control.disabled && control.getAttribute("aria-expanded") === "true"
}

export function collapseTurnProcessControls(controls: Iterable<HTMLButtonElement>): void {
    for (const control of controls) {
        if (!shouldCollapseTurnProcessControl(control)) continue
        const scroller = control.closest<HTMLElement>(CONVERSATION_SCROLL_SELECTOR)
        const scrollTop = scroller?.scrollTop ?? null
        control.click()
        if (scroller !== null && scrollTop !== null && scroller.scrollTop !== scrollTop) scroller.scrollTop = scrollTop
    }
}

export function installSessionSwitchTurnFold(defersCollapse: () => boolean): () => void {
    let sessionId = readMainSessionId()
    let timer = 0
    const collapse = (): void => {
        timer = 0
        if (defersCollapse()) return
        for (const content of document.querySelectorAll<HTMLElement>(CONVERSATION_CONTENT_SELECTOR)) {
            if (content.getAttribute(CONVERSATION_SESSION_ATTRIBUTE) !== sessionId) continue
            collapseTurnProcessControls(content.querySelectorAll<HTMLButtonElement>(TURN_PROCESS_CONTROL_SELECTOR))
        }
    }
    const observer = new MutationObserver(records => {
        let mayChangeSession = false
        for (const record of records) {
            if (record.type === "attributes" && record.attributeName === CONVERSATION_SESSION_ATTRIBUTE) {
                mayChangeSession = true
                break
            }
            for (const node of record.addedNodes) {
                if (node instanceof HTMLElement
                    && (node.matches(CONVERSATION_CONTENT_SELECTOR) || node.querySelector(CONVERSATION_CONTENT_SELECTOR) !== null)) {
                    mayChangeSession = true
                    break
                }
            }
            if (mayChangeSession) break
        }
        if (!mayChangeSession) return
        const nextSessionId = readMainSessionId()
        if (nextSessionId === null || nextSessionId === sessionId) return
        sessionId = nextSessionId
        if (timer !== 0) window.clearTimeout(timer)
        timer = window.setTimeout(collapse, 0)
    })
    observer.observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeFilter: [CONVERSATION_SESSION_ATTRIBUTE],
    })
    return () => {
        observer.disconnect()
        if (timer !== 0) window.clearTimeout(timer)
        timer = 0
    }
}

function readMainSessionId(): string | null {
    return document.querySelector<HTMLElement>("[data-conversation-content][data-conversation-variant=\"main\"]")
        ?.getAttribute(CONVERSATION_SESSION_ATTRIBUTE) ?? null
}
