import {CALL_ROW_SELECTOR, CHAT_FLOW_SELECTOR, THINK_ROW_SELECTOR} from "../../dom-contract"

/** 已经挂好的文字是基线。只有流式容器内部的增量才交给淡入 */
export function observeTokenText(
    append: (root: Element, node: Text, start: number) => void,
    invalidate: (node: Text) => void,
): () => void {
    const observerByRootMap = new Map<Element, MutationObserver>()
    const watchStream = (root: Element): void => {
        if (observerByRootMap.has(root) || !root.isConnected || !root.matches(STREAM_SELECTOR)
            || root.closest(CHAT_FLOW_SELECTOR) === null) return

        const streamObserver = new MutationObserver(records => {
            if (document.hidden || !root.isConnected || !root.matches(STREAM_SELECTOR)) return
            const startOffsetByNodeMap = new Map<Text, number>()
            const rebuiltNodeList: Node[] = []
            let remainingTextCount = MAX_ADDED_TEXT_COUNT
            for (const record of records) {
                if (startOffsetByNodeMap.size >= MAX_OFFSET_COUNT) return
                const target = record.target
                if (record.type === "characterData" && target instanceof Text) {
                    // 同一批里 React 可能多次写 nodeValue，保留第一次写之前的边界
                    if (startOffsetByNodeMap.has(target)) continue
                    const before = record.oldValue ?? ""
                    if (target.length > before.length && target.length - before.length <= MAX_APPENDED_TEXT_LENGTH && target.data.startsWith(before)) {
                        startOffsetByNodeMap.set(target, before.length)
                    } else {
                        invalidate(target)
                        if (target.parentNode !== null) rebuiltNodeList.push(target.parentNode)
                    }
                    continue
                }
                if (record.removedNodes.length > 0) {
                    rebuiltNodeList.push(target)
                    continue
                }
                // 展开思考会重新挂整块 Markdown，此时不回放已经生成的文字
                for (const added of record.addedNodes) {
                    if (added instanceof Text) {
                        if (--remainingTextCount < 0) return
                        startOffsetByNodeMap.set(added, 0)
                        continue
                    }
                    if (!(added instanceof HTMLElement) || added.matches(EXCLUDED_SELECTOR)) continue
                    if (added.matches("[data-markdown-variant], [data-variant], [data-disclosure-header]")) continue
                    if (added.tagName === "DIV" && added.closest(THINK_ROW_SELECTOR) !== null) continue
                    const walker = document.createTreeWalker(added, NodeFilter.SHOW_TEXT)
                    for (let child = walker.nextNode(); child !== null; child = walker.nextNode()) {
                        if (--remainingTextCount < 0) return
                        if (child instanceof Text) startOffsetByNodeMap.set(child, 0)
                    }
                }
            }
            for (const [node, start] of startOffsetByNodeMap) {
                const parent = node.parentElement
                if (parent === null || !node.isConnected || node.length <= start || node.length - start > MAX_APPENDED_TEXT_LENGTH) continue
                if (parent.closest("p, li, h1, h2, h3, h4, h5, h6") === null || parent.closest(EXCLUDED_SELECTOR) !== null) continue
                const thinking = parent.closest(THINK_ROW_SELECTOR)
                if (thinking !== null && (!thinking.matches('[data-state="running"][data-expanded]')
                    || parent.closest('[data-markdown-variant="compact"]') === null)) continue
                if (parent.closest("[data-streaming]") !== root) continue
                if (rebuiltNodeList.some(block => block.contains(node))) continue
                append(root, node, start)
            }
        })
        streamObserver.observe(root, {subtree: true, childList: true, characterData: true, characterDataOldValue: true})
        observerByRootMap.set(root, streamObserver)
    }

    const discoverStreams = (element: Element): void => {
        if (element.matches(STREAM_SELECTOR)) watchStream(element)
        for (const root of element.querySelectorAll(STREAM_SELECTOR)) watchStream(root)
    }
    discoverStreams(document.body)
    const discoveryObserver = new MutationObserver(records => {
        for (const [root, streamObserver] of observerByRootMap) {
            if (root.isConnected && root.matches(STREAM_SELECTOR)) continue
            streamObserver.disconnect()
            observerByRootMap.delete(root)
        }
        for (const record of records) {
            if (record.type === "attributes" && record.target instanceof Element) watchStream(record.target)
            for (const added of record.addedNodes) {
                if (added instanceof HTMLElement) discoverStreams(added)
            }
        }
    })
    discoveryObserver.observe(document.body, {subtree: true, childList: true, attributeFilter: ["data-streaming"]})
    return () => {
        discoveryObserver.disconnect()
        for (const streamObserver of observerByRootMap.values()) streamObserver.disconnect()
        observerByRootMap.clear()
    }
}

// DSH 的收起摘要也带 data-streaming，但用的是 span
const STREAM_SELECTOR = "div[data-streaming]"
const EXCLUDED_SELECTOR = [
    CALL_ROW_SELECTOR, "[data-turn-process-hidden]",
    "pre", "code", "kbd", "samp", "table", "math", "svg", "button", "textarea", "script", "style",
    "[hidden]", '[aria-hidden="true"]', "[data-shimmer]", "[data-disclosure-header]", "[data-program-call]",
    "[data-footnotes]", "[data-turn-process-inline]", "[role=math]", "[data-chat-motion]",
].join(", ")
const MAX_OFFSET_COUNT = 64
const MAX_ADDED_TEXT_COUNT = 64
const MAX_APPENDED_TEXT_LENGTH = 256
