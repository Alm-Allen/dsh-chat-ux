/**
 * 「自动开合」那三块的观察者：思考行、过程组与程序行共用同一份。
 *
 * 三块共用这一份，一条 record 只跑一次 closest 就同时认出「这是哪一行」「这是哪个组」与
 * 「这是哪个程序行」。新增子树在空闲片段里从最新节点开始分段扫描。
 *
 * 这里不替三块判断该不该动手，只回答「这一批变化碰到了谁」。目标从 record 祖先链识别，新增子树交给渐进扫描：
 * MutationObserver 回调不再同步遍历新会话的整棵 DOM。
 */
import {createIdleLoop, createReverseElementScanner} from "../motion/idle-work"

import {
    CHAT_FLOW_SELECTOR,
    MOTION_ATTRIBUTE,
    PROCESS_EXPANDED_MODE_ATTRIBUTE,
    PROCESS_GROUP_SELECTOR,
    PROGRAM_CALL_SELECTOR,
    SHIMMER_ATTRIBUTE,
    THINK_ROW_SELECTOR,
} from "../../dom-contract"

/**
 * 组根上的标记：这个组的组头此刻带着实时细节（标准或详细两档，且这一段过程还没结束）。
 * 观察者要知道它，因为组头文本的逐字变化只在这个标记还没写上时才有用
 */
export const LIVE_DETAIL_ATTRIBUTE = "data-chat-ux-live-detail"

/**
 * 装上三块共用的观察者。sync 在空闲片段里小批调用，先处理最新变化
 */
export function createFoldWatch(
    sync: (
        rowList: readonly HTMLElement[],
        groupList: readonly HTMLElement[],
        programList: readonly HTMLElement[],
    ) => void,
): () => void {
    // 这一批变化碰到的行、组与程序行
    const touchedRows = new Set<HTMLElement>()
    const touchedGroups = new Set<HTMLElement>()
    const touchedPrograms = new Set<HTMLElement>()
    // 栈尾是最新变化，先让新会话末尾进入可交互状态
    const touchedRowStack: HTMLElement[] = []
    const touchedGroupStack: HTMLElement[] = []
    const touchedProgramStack: HTMLElement[] = []
    const touch = <T extends HTMLElement>(set: Set<T>, stack: T[], element: T): void => {
        if (set.has(element)) return
        set.add(element)
        stack.push(element)
    }

    // 只有组头实时细节需要逐字变化，正文和思考内容只看结构和阶段
    const observedHeaderSet = new WeakSet<Element>()
    const watchGroupTitle = (group: Element): void => {
        const header = group.querySelector("button[data-process-activity]")
        if (header === null || observedHeaderSet.has(header)) return
        observedHeaderSet.add(header)
        observer.observe(header, {subtree: true, characterData: true, childList: true})
    }
    const scanner = createReverseElementScanner(element => {
        if (!(element instanceof HTMLElement)) return
        if (element.matches(PROCESS_GROUP_SELECTOR)) touch(touchedGroups, touchedGroupStack, element)
        if (element.matches(THINK_ROW_SELECTOR)) touch(touchedRows, touchedRowStack, element)
        if (element.matches(PROGRAM_CALL_SELECTOR)) touch(touchedPrograms, touchedProgramStack, element)
    })
    const idleLoop = createIdleLoop((deadline) => {
        const startedAt = performance.now()
        const hasTime = (): boolean => performance.now() - startedAt < MAX_IDLE_SLICE_MS
            && (deadline.didTimeout || deadline.timeRemaining() > MIN_IDLE_REMAINING_MS)
        const syncTouched = (): void => {
            const rowList = takeLatest(touchedRows, touchedRowStack)
            const groupList = takeLatest(touchedGroups, touchedGroupStack)
            const programList = takeLatest(touchedPrograms, touchedProgramStack)
            for (const group of groupList) watchGroupTitle(group)
            if (rowList.length > 0 || groupList.length > 0 || programList.length > 0) {
                sync(rowList, groupList, programList)
            }
        }
        if (hasTime()) syncTouched()
        let scannedElementCount = 0
        while (hasTime() && scanner.hasPending() && scannedElementCount < MAX_SCAN_STEPS_PER_SLICE) {
            scanner.step()
            scannedElementCount += 1
        }
        return touchedRows.size > 0 || touchedGroups.size > 0 || touchedPrograms.size > 0 || scanner.hasPending()
    }, IDLE_CALLBACK_TIMEOUT_MS)
    const observer = new MutationObserver((records) => {
        for (const record of records) {
            // 本插件自己写上去的标记不算数：它们一变，三块的结论一分都不变
            const attributeName = record.attributeName
            if (attributeName !== null && attributeName.startsWith(OWN_ATTRIBUTE_PREFIX)) continue
            if (record.type === "childList" && !hasElement(record.addedNodes)
                && !(record.target instanceof Element && record.target.closest("button[data-process-activity]"))) continue
            // 变化落在哪个节点上，就顺着它往上找一次，行、组与程序行一次问出来
            const target = record.target
            const changedElement = target instanceof Element ? target : target.parentElement
            const anchor = changedElement?.closest<HTMLElement>(ANCHOR_SELECTOR) ?? null
            const row = anchor !== null && anchor.matches(THINK_ROW_SELECTOR) ? anchor : null
            const group = anchor !== null && anchor.matches(PROCESS_GROUP_SELECTOR) ? anchor : null
            const program = anchor !== null && anchor.matches(PROGRAM_CALL_SELECTOR) ? anchor : null
            // 组头里的实时细节随流式逐字变，而 React 更新文本走的是 nodeValue，也就是 characterData。
            // 它只有一个用处：细节从空变成非空，而那一刻组根上还没有替代标签。标记写上之后，替不替文本
            // 由组体开不开决定，再变也不改结论；思考行的阶段看的是 data-state，与它里面正出的字无关。
            // 所以同一段逐字流式里，一个组只因为它排进首个空闲片段，后面的字不再各排一次
            if (record.type === "characterData") {
                if (group === null || group.hasAttribute(LIVE_DETAIL_ATTRIBUTE)) continue
                touch(touchedGroups, touchedGroupStack, group)
                continue
            }
            if (row !== null) touch(touchedRows, touchedRowStack, row)
            if (group !== null) touch(touchedGroups, touchedGroupStack, group)
            if (program !== null) touch(touchedPrograms, touchedProgramStack, program)
            for (const node of record.addedNodes) {
                if (node instanceof Element) scanner.enqueue(node)
            }
        }
        if (touchedRows.size > 0 || touchedGroups.size > 0 || touchedPrograms.size > 0 || scanner.hasPending()) {
            idleLoop.schedule()
        }
    })
    const root = document.body ?? document.documentElement
    observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        // 只盯会改变某一行、某个组或某个程序行阶段的那几个属性名
        attributeFilter: WATCHED_ATTRIBUTES,
    })
    for (const content of document.querySelectorAll<HTMLElement>(CHAT_FLOW_SELECTOR)) scanner.enqueue(content)
    if (scanner.hasPending()) idleLoop.schedule()

    return () => {
        idleLoop.dispose()
        observer.disconnect()
        touchedRows.clear()
        touchedGroups.clear()
        touchedPrograms.clear()
        touchedRowStack.length = 0
        touchedGroupStack.length = 0
        touchedProgramStack.length = 0
        scanner.clear()
    }
}

// 认行、认组与认程序行一次问出来：三块的锚点在同一条祖先链上，分三次 closest 就是三趟
const ANCHOR_SELECTOR = `${THINK_ROW_SELECTOR}, ${PROCESS_GROUP_SELECTOR}, ${PROGRAM_CALL_SELECTOR}`

// 本插件自己写在页面上的属性。它们在 attributeFilter 之外、本来就不会产生 record，这条判据只是兜底
const OWN_ATTRIBUTE_PREFIX = "data-chat-ux-"

// 限制每个空闲片段的同步量与扫描量
const MAX_TOUCHED_PER_SLICE = 2
const MAX_TOUCHED_CANDIDATES_PER_SLICE = 96
const MAX_SCAN_STEPS_PER_SLICE = 96
const MAX_IDLE_SLICE_MS = 4
const MIN_IDLE_REMAINING_MS = 1
const IDLE_CALLBACK_TIMEOUT_MS = 200

// 从栈尾取最新的变化，旧内容留在后续空闲片段补齐
function takeLatest<T extends HTMLElement>(set: Set<T>, stack: T[]): T[] {
    const result: T[] = []
    let candidateCount = 0
    while (stack.length > 0 && result.length < MAX_TOUCHED_PER_SLICE
        && candidateCount < MAX_TOUCHED_CANDIDATES_PER_SLICE) {
        const element = stack.pop()
        candidateCount += 1
        if (element === undefined || !set.delete(element)) continue
        if (!element.isConnected) continue
        result.push(element)
    }
    return result
}

/**
 * 这三块认得的那几个属性名。dsh 的折叠动效在官方批量折叠期间会往行上写 data-chat-motion，
 * 那时这一行的开合归它管，摘掉之后还要再扫一遍，所以它也在这个范围里
 */
const WATCHED_ATTRIBUTES = [
    "data-state",
    "data-expanded",
    // 程序行的开合看 aria-expanded：从「完全展开」切回标准或详细档、或 turn reset 让 useDisclosure 复位时，
    // data-state 不动，只有这个属性会变。自动点击与读者点击分别由 attemptedPhaseMap、touchedPhaseMap 兜底
    "aria-expanded",
    SHIMMER_ATTRIBUTE,
    // 组头那个控件上的活动名。它一变，组头的标签就整段换掉，而 React 换文本可能是替换整个文本节点，
    // 那条路不会走 characterData，也就绕过了下面那条「逐字变化只扫一次」的收敛
    "data-process-activity",
    "hidden",
    PROCESS_EXPANDED_MODE_ATTRIBUTE,
    MOTION_ATTRIBUTE,
]

// 这一批新挂上来的节点里有没有元素
function hasElement(nodes: NodeList): boolean {
    for (const node of nodes) if (node instanceof Element) return true
    return false
}
