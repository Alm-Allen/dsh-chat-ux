/** 简洁档按轮次投影原生消息，切换展示或卸载时恢复默认投影。 */
import {diffTotals} from "@deepseek-ai/dsh-client-ui-primitives"
import type {ConfigForm, LocaleLike} from "../../settings/settings-scope"
import type {NativeSlots} from "../native-entry"
import {motion as scheduler} from "../motion/scheduler"
import {activityLabel, readTurnInfo, watchActivity, type ActivityFrame} from "./activity"
import {createActivityPlayback} from "./activity-playback"
import {COMPACT_MOTION_CSS, mountCompactMotion} from "./motion"
import {COMPACT_COUNT_CSS} from "./motion-styles"
import {planTurnSections, type TurnInfo, type TurnRow} from "./turn-plan"
import {createWhalePlayback} from "./whale-playback"
import {
    COMPACT_ATTRIBUTE, COMPACT_BODY_ATTRIBUTE, COMPACT_FLOW_ATTRIBUTE, COMPACT_HEAD_ATTRIBUTE,
    COMPACT_MODE_EVENT, COMPACT_MOTION_ATTRIBUTE, COMPACT_SCROLL_DOWN_ATTRIBUTE, COMPACT_SCROLL_UP_ATTRIBUTE,
    COMPACT_SECTION_CSS, COMPACT_TIMER_ATTRIBUTE, formatCompactElapsed, ONLY_THINKING_SELECTOR,
} from "./compact-styles"

// 宿主 ui-chat 表单里简洁档唯一需要的字段
export interface CompactChatSettings {
    transcriptView?: string | null | undefined
}

export interface CompactShellOptions {
    slots: NativeSlots
    chatSettings: ConfigForm<CompactChatSettings>
    getLocale: () => LocaleLike | undefined
    liveDiff: () => boolean
    followOn: () => boolean
}

/**
 * 退出简洁档时清理组头、计时与共享粒子图集。
 */
export function installCompactShell(options: CompactShellOptions): () => void {
    const locale = options.getLocale()
    let disposed = false
    let mount: {dispose: () => void} | null = null
    let mountedChinese: boolean | null = null

    function sync(): void {
        if (disposed) return
        const wanted = options.chatSettings.getSnapshot().value?.transcriptView === "compact"
        const chinese = isChineseLocale(locale)
        if (!wanted) {
            if (mount === null) return
            mount.dispose()
            mount = null
            mountedChinese = null
            document.dispatchEvent(new Event(COMPACT_MODE_EVENT))
            return
        }
        if (mount !== null && mountedChinese === chinese) return
        mount?.dispose()
        // 先让折叠模块清除标准档的标题替换，再接管本轮。
        document.documentElement.setAttribute(COMPACT_ATTRIBUTE, "")
        document.dispatchEvent(new Event(COMPACT_MODE_EVENT))
        mount = mountCompactDom(options, chinese)
        mountedChinese = chinese
    }

    const stopSettings = options.chatSettings.subscribe(sync)
    const stopLocale = locale?.subscribe(sync) ?? null
    sync()

    return () => {
        if (disposed) return
        disposed = true
        stopSettings()
        stopLocale?.()
        mount?.dispose()
        mount = null
        document.dispatchEvent(new Event(COMPACT_MODE_EVENT))
    }
}

function isChineseLocale(locale: LocaleLike | undefined): boolean {
    const active = locale?.getSnapshot().active
    if (typeof active === "string" && active !== "") return active.toLowerCase().startsWith("zh")
    if (typeof navigator === "undefined") return false
    return navigator.language.toLowerCase().startsWith("zh")
}

const FLOW = '[data-slot="conversation.chat.flow"]'
const SESSION = "data-conversation-session"
const TURN_CONTROL = '[data-chat-flow-kind="turn-process"]'
const NATIVE_CONTROL = "button[data-turn-process]"

function mountCompactDom(options: CompactShellOptions, chinese: boolean) {
    const playback = createWhalePlayback()
    const flows = new Map<HTMLElement, NonNullable<ReturnType<typeof projectFlow>>>()
    const refresh = (flow: HTMLElement): void => {
        const sessionId = flow.closest(`[${SESSION}]`)?.getAttribute(SESSION)
        let current = flows.get(flow)
        if (current && (!flow.isConnected || current.sessionId !== sessionId)) {
            current.dispose()
            flows.delete(flow)
            current = undefined
        }
        if (!flow.isConnected || !sessionId) return
        if (!current) {
            current = projectFlow(flow, sessionId, options, chinese, playback)
            if (!current) return
            flows.set(flow, current)
        }
        current.sync()
    }

    const scope = scheduler.createScope("compact-projection", "layout")
    let refreshPending = false
    const refreshAll = (): void => {
        refreshPending = false
        for (const flow of flows.keys()) if (!flow.isConnected) refresh(flow)
        for (const flow of document.querySelectorAll<HTMLElement>(FLOW)) refresh(flow)
    }
    const observer = new MutationObserver(records => {
        // 首发会同时换输入区和消息树。落地后只投影最新 DOM，不逐批创建组头、订阅和鲸鱼图集。
        if (refreshPending) return
        if (scheduler.backgroundPaused()) {
            refreshPending = true
            scope.schedule(refreshAll)
            return
        }
        const dirty = new Set<HTMLElement>()
        for (const record of records) {
            const target = record.target
            if (!(target instanceof HTMLElement)) continue
            if (record.attributeName === SESSION) {
                for (const flow of target.querySelectorAll<HTMLElement>(FLOW)) dirty.add(flow)
                continue
            }
            // 只处理顶层行增删、轮次落定与原生开关，正文逐字更新不重排整段历史。
            if (target.matches(FLOW)) {
                dirty.add(target)
                continue
            }
            if (record.attributeName === "aria-expanded" || record.attributeName === "disabled") {
                if (!target.matches(NATIVE_CONTROL)) continue
            }
            const owner = target.closest<HTMLElement>(FLOW)
            if (owner) {
                if (record.type === "attributes" || target.closest(TURN_CONTROL)) dirty.add(owner)
                continue
            }
            for (const node of record.addedNodes) {
                if (!(node instanceof HTMLElement)) continue
                if (node.matches(FLOW)) dirty.add(node)
                for (const flow of node.querySelectorAll<HTMLElement>(FLOW)) dirty.add(flow)
            }
        }
        for (const flow of flows.keys()) if (!flow.isConnected) dirty.add(flow)
        for (const flow of dirty) refresh(flow)
    })
    observer.observe(document.documentElement, {
        subtree: true, childList: true,
        attributeFilter: [SESSION, "data-chat-empty", "data-chat-turn", "data-chat-group-key", "data-holding", "aria-expanded", "disabled"],
    })
    refreshAll()
    return {dispose() {
        scope.dispose()
        observer.disconnect()
        for (const item of flows.values()) item.dispose()
        flows.clear()
        playback.dispose()
        document.documentElement.removeAttribute(COMPACT_ATTRIBUTE)
    }}
}

/** 只调整浏览器的分发位置。React 仍然能在同一个父节点增删、复用消息，选择和复制也用原件。 */
function projectFlow(
    flow: HTMLElement,
    sessionId: string,
    options: CompactShellOptions,
    chinese: boolean,
    playback: ReturnType<typeof createWhalePlayback>,
) {
    if (!flow.attachShadow || flow.querySelector(":scope > [slot]")) return undefined
    if (flow.shadowRoot && !flow.shadowRoot.querySelector("slot[data-chat-ux-default]")) return undefined
    let root: ShadowRoot
    try {
        root = flow.shadowRoot ?? flow.attachShadow({mode: "open"})
    } catch {
        return undefined
    }
    const style = document.createElement("style")
    style.textContent = COMPACT_SECTION_CSS + COMPACT_MOTION_CSS + COMPACT_COUNT_CSS
    // 默认槽不带名字。退出简洁档后只留它原序透传全部原生行，包括将来追加的消息。
    const original = document.createElement("slot")
    original.setAttribute("data-chat-ux-default", "")
    root.replaceChildren(style, original)
    flow.setAttribute(COMPACT_FLOW_ATTRIBUTE, "")
    const sections = new Map<HTMLElement, ReturnType<typeof createSection>>()
    const assigned = new Set<HTMLElement>()
    const completed = new WeakMap<HTMLElement, TurnInfo>()
    const settledThinking = new WeakSet<HTMLElement>()
    let sequence = 0
    let live: ReturnType<typeof mountLiveHeader> | undefined
    let clock: {control: HTMLElement; start: number} | undefined

    const sync = (): void => {
        const elements = Array.from(flow.children) as HTMLElement[]
        const rows = elements.map((element): TurnRow => {
            const groupKey = element.dataset.chatGroupKey ?? ""
            // 历史纯思考组不应留下一个展开后空白的段。活动组可能随后追加工具，不能缓存。
            const onlyThinking = !!groupKey && (settledThinking.has(element) || element.matches(ONLY_THINKING_SELECTOR))
            if (onlyThinking && !element.querySelector("button[data-process-activity] [data-shimmer]")) {
                settledThinking.add(element)
            }
            return {
                kind: element.dataset.chatFlowKind ?? "",
                turn: element.dataset.chatTurn ?? "",
                nodeKey: element.dataset.chatNodeKey ?? "",
                groupKey, onlyThinking,
                process: element.hasAttribute("data-turn-process-member"),
                empty: element.hasAttribute("data-chat-empty"),
            }
        })
        const parts = planTurnSections(rows, (row, replies, index) => {
            const control = elements[index]
            if (!control) return {}
            const cached = completed.get(control)
            if (!row.empty && cached) return cached
            const info = readTurnInfo(options.slots, sessionId, row.nodeKey, replies)
            if (!row.empty && info.answerKey !== undefined) completed.set(control, info)
            return info
        })
        // 首个控制行到达前暂借运行标记；holding 仅占位，不是下一轮。
        const status = elements.findIndex(row => row.matches("[data-chat-running]:not([data-holding])"))
        if (status >= 0 && !parts.some(part => part.live) && rows[status - 1]?.kind !== "turn-tail") {
            parts.push({control: status, start: status + 1, end: status + 1, live: true, info: {}})
        }

        const used = new Set<HTMLElement>()
        const placements = new Map<HTMLElement, string>()
        let previous: Element = original
        let after = ""
        let cursor = 0
        let running = false
        for (const part of parts) {
            const control = elements[part.control]
            const anchor = elements[part.start - 1]
            if (!control || !anchor) continue
            const first = control === anchor
            const start = first ? part.control : part.start
            for (; cursor < start; cursor++) {
                const row = elements[cursor]
                if (row && after) placements.set(row, after)
            }
            let section = sections.get(anchor)
            if (!section) {
                section = createSection(++sequence, chinese)
                sections.set(anchor, section)
            }
            used.add(anchor)
            if (previous.nextSibling !== section.element) previous.after(section.element)
            previous = section.element
            if (first) placements.set(control, section.title.name)
            for (cursor = part.start; cursor < part.end; cursor++) {
                const row = elements[cursor]
                if (row) placements.set(row, section.slot.name)
            }
            after = section.after.name
            const native = !part.live ? control.querySelector<HTMLButtonElement>(NATIVE_CONTROL) : null
            const liveNow = part.live && !elements[part.end]?.hasAttribute("data-holding")
            if (live?.section === section && !liveNow) {
                live.dispose()
                live = undefined
            }
            section.update(
                liveNow, native, part.info.interrupted === true,
                first, part.openSegment === true,
            )
            if (!liveNow) continue
            running = true
            if (clock?.control !== control) clock = {control, start: part.info.startTime ?? Date.now()}
            if (live?.section !== section) {
                live?.dispose()
                live = mountLiveHeader(section, clock.start, options, sessionId, chinese, playback)
            }
            live.group(part.activityKey ?? "")
        }
        for (; cursor < elements.length; cursor++) {
            const row = elements[cursor]
            if (row && after) placements.set(row, after)
        }
        if (!running) {
            live?.dispose()
            live = undefined
            clock = undefined
        }
        for (const [anchor, section] of sections) {
            if (used.has(anchor)) continue
            section.dispose()
            section.element.remove()
            sections.delete(anchor)
        }
        for (const row of assigned) {
            if (placements.has(row)) continue
            row.removeAttribute("slot")
            assigned.delete(row)
        }
        for (const [row, name] of placements) {
            if (row.slot !== name) row.slot = name
            assigned.add(row)
        }
    }
    return {sessionId, sync, dispose() {
        live?.dispose()
        for (const section of sections.values()) section.dispose()
        sections.clear()
        for (const row of assigned) row.removeAttribute("slot")
        root.replaceChildren(original)
        flow.removeAttribute(COMPACT_FLOW_ATTRIBUTE)
    }}
}

function createSection(id: number, chinese: boolean) {
    const element = document.createElement("section")
    const title = document.createElement("slot")
    title.name = `dsh-title-${id}`
    const button = document.createElement("button")
    button.type = "button"
    button.setAttribute(COMPACT_HEAD_ATTRIBUTE, "")
    const body = document.createElement("div")
    body.id = `dsh-compact-body-${id}`
    body.setAttribute(COMPACT_BODY_ATTRIBUTE, "")
    button.setAttribute("aria-controls", body.id)
    const content = document.createElement("div")
    const slot = document.createElement("slot")
    slot.name = `dsh-body-${id}`
    content.append(slot)
    body.append(content)
    const after = document.createElement("slot")
    after.name = `dsh-after-${id}`
    element.append(title, button, body, after)
    const syncScrollEdges = (): void => {
        if (body.hasAttribute("hidden")) {
            body.removeAttribute(COMPACT_SCROLL_UP_ATTRIBUTE)
            body.removeAttribute(COMPACT_SCROLL_DOWN_ATTRIBUTE)
            return
        }
        const scrollRange = body.scrollHeight - body.clientHeight
        body.toggleAttribute(COMPACT_SCROLL_UP_ATTRIBUTE, body.scrollTop > 1)
        body.toggleAttribute(COMPACT_SCROLL_DOWN_ATTRIBUTE, body.scrollTop < scrollRange - 1)
    }
    const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(syncScrollEdges) : null
    resizeObserver?.observe(body)
    resizeObserver?.observe(content)
    body.addEventListener("scroll", syncScrollEdges)
    let mode: "live" | "native" | "closed" | "open" | undefined
    let nativeButton: HTMLButtonElement | null = null
    const setOpen = (open: boolean): void => {
        if (button.getAttribute("aria-expanded") === String(open) && body.hasAttribute("hidden") !== open) return
        if (open) body.removeAttribute("hidden")
        else body.setAttribute("hidden", "until-found")
        button.setAttribute("aria-expanded", String(open))
        syncScrollEdges()
    }
    button.onclick = () => setOpen(body.hasAttribute("hidden"))
    body.addEventListener("beforematch", () => {
        if (nativeButton?.getAttribute("aria-expanded") === "false") nativeButton.click()
        setOpen(true)
    })
    return {element, title, button, body, content, slot, after,
        // 正文投到 after 插槽不影响开合。只有本轮结束才将展示权交还原生标题。
        update(
            active: boolean,
            native: HTMLButtonElement | null,
            interrupted: boolean,
            nativeOwned = true,
            openSegment = false,
        ) {
            // 正常结束沿用原生时长按钮及其开合状态；插话使它不可用时，各段自己开合。
            nativeButton = native && !native.disabled ? native : null
            const next = openSegment ? "open" : active ? "live" : nativeOwned && nativeButton ? "native" : "closed"
            if (next === "native") setOpen(nativeButton?.getAttribute("aria-expanded") === "true")
            const hideTitle = nativeOwned && native !== null && !nativeButton
            const desiredTitleHidden = next === "open" || hideTitle
            if (mode === next && title.hidden === desiredTitleHidden) return
            const changed = mode !== next
            mode = next
            title.hidden = desiredTitleHidden
            button.hidden = mode === "native" || mode === "open"
            if (mode === "native") return
            if (mode === "open") {
                if (changed) setOpen(true)
                return
            }
            if (changed) setOpen(active || interrupted)
            if (!active) button.textContent = native?.textContent?.trim() || (chinese ? "工作过程" : "Work details")
        },
        dispose() {
            resizeObserver?.disconnect()
            body.removeEventListener("scroll", syncScrollEdges)
        },
    }
}

function mountLiveHeader(
    section: ReturnType<typeof createSection>,
    start: number,
    options: CompactShellOptions,
    sessionId: string,
    chinese: boolean,
    playback: ReturnType<typeof createWhalePlayback>,
) {
    const {button, body, content} = section
    const line = document.createElement("span")
    line.setAttribute(COMPACT_MOTION_ATTRIBUTE, "")
    const timer = document.createElement("span")
    timer.setAttribute(COMPACT_TIMER_ATTRIBUTE, "")
    timer.setAttribute("aria-hidden", "true")
    button.replaceChildren(line, timer)
    const motion = mountCompactMotion(line, start, playback)
    const updateTime = (): void => {
        timer.textContent = formatCompactElapsed(Math.max(1000, Date.now() - start), chinese)
    }
    updateTime()
    const timerId = window.setInterval(updateTime, 1000)
    let groupKey: string | undefined
    let stopActivity: (() => void) | undefined
    const player = createActivityPlayback(chinese)
    const scope = scheduler.createScope("compact-activity", "decoration")
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let wake = 0
    let resume = false
    const request = (): void => {
        if (wake) window.clearTimeout(wake)
        wake = 0
        if (!document.hidden) scope.schedule(paint)
    }
    const paint = (): void => {
        if (document.hidden) return
        const {frame, interval, wait} = player.next(performance.now(), resume || reduced.matches)
        resume = false
        if (frame) {
            const added = frame.added === undefined ? "" : ` +${frame.added}`
            const removed = frame.removed === undefined ? "" : ` -${frame.removed}`
            button.setAttribute("aria-label", activityLabel(frame, true) + added + removed)
            motion.update(frame, interval)
        }
        if (wait === undefined) return
        if (wait > 20) wake = window.setTimeout(request, wait - 12)
        else request()
    }
    const receive = (frame: ActivityFrame, batch: ActivityFrame[]): void => {
        // 恢复可见时 next 会丢弃旧队列；这里也要识别同批已结束的工具。
        player.push(frame, batch, performance.now())
        request()
    }
    const onVisibility = (): void => {
        resume = true
        request()
    }
    document.addEventListener("visibilitychange", onVisibility)
    reduced.addEventListener("change", request)

    // 仅跟随这一个运行段。拖动滚动条、滚轮回看时让位，读者回到底部后再跟随。
    let following = true
    let lastTop = 0
    const onScroll = (): void => {
        if (body.scrollHeight - body.clientHeight - body.scrollTop <= 1) following = true
        else if (body.scrollTop < lastTop) following = false
        lastTop = body.scrollTop
    }
    const onWheel = (event: WheelEvent): void => {
        if (event.deltaY < 0 && body.scrollTop > 0 && !event.ctrlKey) following = false
    }
    const size = new ResizeObserver(() => {
        if (!following || !options.followOn() || body.hasAttribute("hidden")) return
        if (body.scrollHeight - body.clientHeight - body.scrollTop > 1) body.scrollTop = body.scrollHeight
        lastTop = body.scrollTop
    })
    size.observe(content)
    size.observe(body)
    body.addEventListener("scroll", onScroll)
    body.addEventListener("wheel", onWheel, {passive: true})
    return {section,
        group(key: string) {
            if (groupKey === key) return
            const newGroup = groupKey !== undefined
            groupKey = key
            stopActivity?.()
            stopActivity = undefined
            if (!key) {
                receive({kind: "idle", text: "", lineKey: "idle", onlyThinking: false}, [])
                return
            }
            stopActivity = watchActivity(options.slots, sessionId, key, chinese, options.liveDiff, receive, diffTotals, newGroup)
        },
        dispose() {
            stopActivity?.()
            document.removeEventListener("visibilitychange", onVisibility)
            reduced.removeEventListener("change", request)
            if (wake) window.clearTimeout(wake)
            scope.dispose()
            size.disconnect()
            body.removeEventListener("scroll", onScroll)
            body.removeEventListener("wheel", onWheel)
            window.clearInterval(timerId)
            motion.dispose()
            button.removeAttribute("aria-label")
            button.replaceChildren()
        },
    }
}
