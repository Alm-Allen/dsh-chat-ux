/**
 * 「自动开合」那三块的观察者：思考行、过程组与程序行共用同一份。
 *
 * 三块共用这一份，一条 record 只跑一次 closest 就同时认出「这是哪一行」「这是哪个组」与
 * 「这是哪个程序行」，同一批变化只遍历一次、只排一帧。
 *
 * 这里不替三块判断该不该动手，只回答「这一批变化碰到了谁」。认元素从 record 里拿引用、不回头查文档：
 * closest 只是几层祖先的事，querySelectorAll 要遍历整篇文档，同样的活差着一个量级
 */
import {motion} from "../motion/scheduler"
import {COMPACT_HEAD_ATTRIBUTE} from "../compact/compact-styles"

import {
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
 * 装上三块共用的观察者。sync 每帧最多跑一次，拿到的是这一批变化碰到的行、组与程序行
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
    const motionScope = motion.createScope("auto-fold", "layout")
    const flushTouched = (): void => {
        for (const group of touchedGroups) watchGroupTitle(group)
        const rowList = [...touchedRows]
        const groupList = [...touchedGroups]
        const programList = [...touchedPrograms]
        touchedRows.clear()
        touchedGroups.clear()
        touchedPrograms.clear()
        sync(rowList, groupList, programList)
    }

    // 只有组头实时细节需要逐字变化，正文和思考内容只看结构和阶段
    const observedHeaderSet = new WeakSet<Element>()
    const watchGroupTitle = (group: Element): void => {
        const header = group.querySelector("button[data-process-activity]")
        if (header === null || observedHeaderSet.has(header)) return
        observedHeaderSet.add(header)
        observer.observe(header, {subtree: true, characterData: true, childList: true})
    }
    const observer = new MutationObserver((records) => {
        const knownRowCount = touchedRows.size
        const knownGroupCount = touchedGroups.size
        const knownProgramCount = touchedPrograms.size
        for (const record of records) {
            // 本插件自己写上去的标记不算数：它们一变，三块的结论一分都不变
            const attributeName = record.attributeName
            if (attributeName !== null && attributeName.startsWith(OWN_ATTRIBUTE_PREFIX)) continue
            if (record.type === "childList" && !hasElement(record.addedNodes)
                && !(record.target instanceof Element && record.target.closest("button[data-process-activity]"))) continue
            // 变化落在哪个节点上，就顺着它往上找一次，行、组与程序行一次问出来
            const target = record.target
            const changedElement = target instanceof Element ? target : target.parentElement
            if (changedElement?.closest(`[${COMPACT_HEAD_ATTRIBUTE}]`)) continue
            const anchor = changedElement?.closest<HTMLElement>(ANCHOR_SELECTOR) ?? null
            const row = anchor !== null && anchor.matches(THINK_ROW_SELECTOR) ? anchor : null
            const group = anchor !== null && anchor.matches(PROCESS_GROUP_SELECTOR) ? anchor : null
            const program = anchor !== null && anchor.matches(PROGRAM_CALL_SELECTOR) ? anchor : null
            // 组头里的实时细节随流式逐字变，而 React 更新文本走的是 nodeValue，也就是 characterData。
            // 它只有一个用处：细节从空变成非空，而那一刻组根上还没有替代标签。标记写上之后，替不替文本
            // 由组体开不开决定，再变也不改结论；思考行的阶段看的是 data-state，与它里面正出的字无关。
            // 所以同一段逐字流式里，一个组只因为它排第一帧，后面的字不再各排一帧
            if (record.type === "characterData") {
                if (group === null || group.hasAttribute(LIVE_DETAIL_ATTRIBUTE)) continue
                touchedGroups.add(group)
                continue
            }
            if (row !== null) touchedRows.add(row)
            if (group !== null) touchedGroups.add(group)
            if (program !== null) touchedPrograms.add(program)
            for (const node of record.addedNodes) {
                if (!(node instanceof HTMLElement)) continue
                if (node.matches(PROCESS_GROUP_SELECTOR)) touchedGroups.add(node)
                if (node.matches(THINK_ROW_SELECTOR)) touchedRows.add(node)
                if (node.matches(PROGRAM_CALL_SELECTOR)) touchedPrograms.add(node)
                // 新挂上来的子树里可能连着行、组或程序行：组头是晚于组根挂上来的（dsh 先是 data 未到、渲染空），
                // 所以非锚点的节点也要往下看一眼
                for (const found of node.querySelectorAll<HTMLElement>(ANCHOR_SELECTOR)) {
                    if (found.matches(PROCESS_GROUP_SELECTOR)) touchedGroups.add(found)
                    else if (found.matches(THINK_ROW_SELECTOR)) touchedRows.add(found)
                    else touchedPrograms.add(found)
                }
            }
        }
        // 跟这三块无关的变化（侧栏、插件管理页、组里的工具行出字……）不值得排一帧
        if (
            touchedRows.size === knownRowCount
            && touchedGroups.size === knownGroupCount
            && touchedPrograms.size === knownProgramCount
        ) return
        motionScope.schedule(flushTouched)
    })
    for (const group of document.querySelectorAll(PROCESS_GROUP_SELECTOR)) watchGroupTitle(group)
    observer.observe(document.body ?? document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        // 只盯会改变某一行、某个组或某个程序行阶段的那几个属性名
        attributeFilter: WATCHED_ATTRIBUTES,
    })

    return () => {
        motionScope.dispose()
        observer.disconnect()
        touchedRows.clear()
        touchedGroups.clear()
        touchedPrograms.clear()
    }
}

// 认行、认组与认程序行一次问出来：三块的锚点在同一条祖先链上，分三次 closest 就是三趟
const ANCHOR_SELECTOR = `${THINK_ROW_SELECTOR}, ${PROCESS_GROUP_SELECTOR}, ${PROGRAM_CALL_SELECTOR}`

// 本插件自己写在页面上的属性。它们在 attributeFilter 之外、本来就不会产生 record，这条判据只是兜底
const OWN_ATTRIBUTE_PREFIX = "data-chat-ux-"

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
