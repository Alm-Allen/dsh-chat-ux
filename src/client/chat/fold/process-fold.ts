/**
 * 运行中的过程组默认展开，这一段结束（最终正文该出来了）再收回去。只对「简洁」与「标准」两档动手：
 * 「详细」与「完全展开」的组体本来就不收纳，判据是组根上的 data-group-expanded-mode
 *
 * 阶段看组头里的 shimmer（data-shimmer，2026-09 之前叫 data-text-shimmer），开合看组体自己的 hidden：
 * 收起时是 hidden="until-found"，展开时整个摘掉。组内的命令卡片也用 shimmer，所以阶段只在组头里查
 *
 * 读者碰过的组按阶段让开；dsh 的折叠动效正在驱动这一行、或读者把「收起时机」选成「下次发送时收起」时也让开
 *
 * 哪一组变了由 fold-observers 一处盯着，与思考行共用同一个观察者；这一份只负责把这些组拉回该有的样子。
 * 组头与组体两个元素在第一次认出来之后记在这个模块里，扫描帧就不必每次再查一遍
 */

import {
    CONVERSATION_SCROLL_SELECTOR,
    FOLLOW_THRESHOLD_PX,
    MOTION_ROW_SELECTOR,
    PROCESS_BODY_SELECTOR,
    PROCESS_EXPANDED_MODE_ATTRIBUTE,
    PROCESS_GROUP_SELECTOR,
    RUNNING_STATE,
    SHIMMER_SELECTOR,
} from "../../dom-contract"
import {LIVE_DETAIL_ATTRIBUTE} from "./fold-observers"
import {beginProgrammaticToggle, endProgrammaticToggle, isProgrammaticToggle} from "./programmatic-toggle"
import {COMPACT_MODE_EVENT, isInsideCompact} from "../compact/compact-styles"

// 组头那个开合控件
const HEADER_SELECTOR = "button[data-process-activity]"

// dsh 把组头标签与实时细节接起来用的分隔符，中英文都是它（message.turnProcess.separator）
const DETAIL_SEPARATOR = " · "

// 组根上的标记：这个组的组体此刻是展开的
const OPEN_ATTRIBUTE = "data-chat-ux-open"

// 组头控件上的属性：标题里只含标签的那半截，供样式表在组体展开时替上
const LABEL_ATTRIBUTE = "data-chat-ux-label"

/**
 * 组头控件上的自定义属性：那半截标签的渐变半宽
 * dsh 的 TextShimmer 按「字符数 × 8px」内联同一个量，样式表照着它把替代文本的流光铺成同样的宽窄
 */
const LABEL_SPREAD_PROPERTY = "--dsh-chat-ux-label-spread"

// 组头控件的可访问名。替上来的文本是伪元素内容，不进可访问性树，原文本又整块让了位，这个名字只能由这里补
const LABEL_NAME_ATTRIBUTE = "aria-label"

// dsh 的 TextShimmer 给每个字符留的渐变半宽
const SHIMMER_PIXELS_PER_CHARACTER = 8

// 这一段过程已经结束，最终正文该出来了
const CLOSED = "closed"

/**
 * 给整页安装过程组的自动展开与收起。deferCollapse 现读、不缓存：读者是否选了「下次发送时收起」。
 * sync 把给到的这些组拉回该有的样子，由共用的观察者每帧调一次；dispose 撤掉这一块的监听与收敛
 */
export function installProcessFold(deferCollapse: () => boolean): {
    sync: (groups: readonly HTMLElement[]) => void
    dispose: () => void
} {
    // 读者最后一次碰某个组时，那个组处在哪个阶段
    const touchedPhaseMap = new WeakMap<Element, string>()
    // 某个组最后一次被尝试切换时处在哪个阶段，所以没引起变化的点击不会被反复重试
    const attemptedPhaseMap = new WeakMap<Element, string>()
    // 组根到它那两个部件：组头控件（要点的那个）与组体（判开合的那个）
    const partsMap = new WeakMap<Element, { header: HTMLElement; body: Element }>()

    // 组头与组体查一次就记住：它们的父子关系在组的生死期里不变，而扫描帧每帧都要问。
    // 组里还没有这两样时返回 null，等下一批变化再试
    const partsOf = (group: HTMLElement): { header: HTMLElement; body: Element } | null => {
        // 缓存只在两样都还挂在这个组里时才算数
        const known = partsMap.get(group) ?? null
        if (known !== null && group.contains(known.header) && group.contains(known.body)) return known
        const header = group.querySelector(HEADER_SELECTOR)
        const body = group.querySelector(PROCESS_BODY_SELECTOR)
        if (!(header instanceof HTMLElement) || body === null) return null
        const parts = {header, body}
        partsMap.set(group, parts)
        return parts
    }

    // 把给到的这些组拉到它们当前阶段该有的样子。收集与收敛之间隔着一帧，其中可能已经有被摘掉的
    const syncGroups = (groups: Iterable<HTMLElement>): void => {
        for (const group of groups) {
            if (!group.isConnected) continue
            // 简洁档接管标题，原生过程组仍可展开工具摘要；程序行由读者手动开合。
            const compact = isInsideCompact(group)
            // 官方正在折叠或展开这一行，这一行的开合归它的批量动画管
            if (group.closest(MOTION_ROW_SELECTOR) !== null) continue
            // 「详细」与「完全展开」两档不收纳组体，而这两档里组头仍在 DOM，只是被裹进一个带 hidden 的壳，
            // 点它一次只会白白翻一次 dsh 自己的 open 状态，读者什么都看不到
            if (group.hasAttribute(PROCESS_EXPANDED_MODE_ATTRIBUTE)) continue
            const parts = partsOf(group)
            if (parts === null) continue
            const {header, body} = parts
            const phase = header.querySelector(SHIMMER_SELECTOR) === null ? CLOSED : RUNNING_STATE
            // 读者选了「下次发送时收起」：运行中照旧展开，结束后不抢收，那一次留给官方
            if (phase === CLOSED && deferCollapse()) continue
            // 实时细节和标签同处一个文本节点；组体展开时只显示前半段，避免和组内思考重复。
            const headerText = compact ? "" : header.textContent ?? ""
            const separatorAt = headerText.indexOf(DETAIL_SEPARATOR)
            const detailed = separatorAt >= 0
            group.toggleAttribute(LIVE_DETAIL_ATTRIBUTE, compact || detailed)
            group.toggleAttribute(OPEN_ATTRIBUTE, !compact && !body.hasAttribute("hidden"))
            if (compact) {
                header.removeAttribute(LABEL_ATTRIBUTE)
                header.style.removeProperty(LABEL_SPREAD_PROPERTY)
                header.removeAttribute(LABEL_NAME_ATTRIBUTE)
                // 成员挂在折叠体内，等第一条可见工作行到达再打开。
                if (phase === RUNNING_STATE && !body.querySelector('[data-chat-flow-kind]:not([data-chat-group-part="reasoning"])')) continue
            } else if (detailed) {
                const label = headerText.slice(0, separatorAt)
                // 这条路径每个扫描帧都会走到，值没变就别写：同值写入也要让 ::after 的 content 重新解析一遍。
                // 两个属性各守各的，非实时细节那一支只摘 LABEL_NAME_ATTRIBUTE，两者可能一有一无
                if (header.getAttribute(LABEL_ATTRIBUTE) !== label) header.setAttribute(LABEL_ATTRIBUTE, label)
                if (header.getAttribute(LABEL_NAME_ATTRIBUTE) !== label) header.setAttribute(LABEL_NAME_ATTRIBUTE, label)
                const spread = `${label.length * SHIMMER_PIXELS_PER_CHARACTER}px`
                // 同上的道理，值没变就别再写一次
                if (header.style.getPropertyValue(LABEL_SPREAD_PROPERTY) !== spread) {
                    header.style.setProperty(LABEL_SPREAD_PROPERTY, spread)
                }
            } else header.removeAttribute(LABEL_NAME_ATTRIBUTE)
            // 这个阶段里读者已经决定过这个组的开合，别碰它
            if (touchedPhaseMap.get(group) === phase) continue
            if (body.hasAttribute("hidden") === (phase === CLOSED)) continue
            // 一次没引起变化的点击，下一次也不会引起变化
            if (attemptedPhaseMap.get(group) === phase) continue
            attemptedPhaseMap.set(group, phase)
            // dsh 的组头 onClick 里有 focus()，那是给真实点击准备的。程序化点击不该把焦点从读者手里拿走，
            // 否则浏览器会给刚开合的组头画一圈焦点框，看着像有人按了 Tab
            const previousFocus = document.activeElement
            // 同一个 focus() 还会把组头滚进视口，而那次 scroll 在 dsh 眼里和读者自己滚一下没有区别：跟随被挂起
            // 五百毫秒采样，这期间 onResize 直接返回不跟随，等它终于跑时内容已经长出去一截，nearBottom 判否，
            // 跟随就此关掉，而读者一下都没碰过键鼠
            const scroller = header.closest<HTMLElement>(CONVERSATION_SCROLL_SELECTOR)
            const scrollTop = scroller === null ? null : scroller.scrollTop
            // 贴底与否要在点击之前量：这一下点击自己就会改布局
            const wasAtBottom = scroller !== null
                && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= FOLLOW_THRESHOLD_PX
            // 这一次点击是本模块派的，折叠守卫与思考行那一侧都不该把它当成读者的意图
            beginProgrammaticToggle()
            try {
                header.click()
            } finally {
                endProgrammaticToggle()
            }
            // 位置要放回去，但不能把贴底的读者放到离底一截的地方：这一次写同样是一次滚动，会被 dsh 认成读者移动。
            // 贴底时直接钉到底
            if (scroller !== null && scrollTop !== null && scroller.scrollTop !== scrollTop) {
                scroller.scrollTop = wasAtBottom ? scroller.scrollHeight : scrollTop
            }
            // 读者本来就停在组头上时，这一句把焦点放回原处，等于什么都没发生
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({preventScroll: true})
            if (document.activeElement === header) header.blur()
        }
    }

    // 记住是读者、而不是本模块刚刚决定了一个组的开合
    const rememberReaderTouched = (event: Event): void => {
        if (isProgrammaticToggle()) return
        const target = event.target
        if (!(target instanceof Element)) return
        const group = target.closest(PROCESS_GROUP_SELECTOR)
        if (group === null) return
        const header = group.querySelector(HEADER_SELECTOR)
        touchedPhaseMap.set(group, header !== null && header.querySelector(SHIMMER_SELECTOR) !== null ? RUNNING_STATE : CLOSED)
    }

    document.addEventListener("click", rememberReaderTouched, true)
    document.addEventListener("keydown", rememberReaderTouched, true)
    const syncAllGroups = (): void => {
        syncGroups(document.querySelectorAll<HTMLElement>(PROCESS_GROUP_SELECTOR))
    }
    // 模式切换时立即重算组头与开合，保留本阶段的读者选择。
    document.addEventListener(COMPACT_MODE_EVENT, syncAllGroups)
    // 装好之后先全量收敛一遍：页面里躺着的那些组也要归位
    syncGroups(document.querySelectorAll<HTMLElement>(PROCESS_GROUP_SELECTOR))

    return {
        sync: syncGroups,
        dispose: () => {
            document.removeEventListener("click", rememberReaderTouched, true)
            document.removeEventListener("keydown", rememberReaderTouched, true)
            document.removeEventListener(COMPACT_MODE_EVENT, syncAllGroups)
        },
    }
}
