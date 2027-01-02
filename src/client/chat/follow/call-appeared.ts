import {
    CHAT_FLOW_SELECTOR, CONVERSATION_SCROLL_SELECTOR, CONVERSATION_SESSION_ATTRIBUTE, CONVERSATION_SESSION_SELECTOR,
    FOLLOWING_TAIL_ATTRIBUTE, FOLLOWING_TAIL_SELECTOR, PROCESS_BODY_SELECTOR,
    PROCESS_CONTENT_SELECTOR, PROCESS_EXPANDED_MODE_ATTRIBUTE, PROCESS_GROUP_SELECTOR, SHIMMER_SELECTOR,
} from "../../dom-contract"
import {isFoldGlideBusy} from "../fold/fold-glide"
import {motion} from "../motion/scheduler"
import type {MotionFrame} from "../motion/scheduler"
import {APPEAR_ATTRIBUTE, APPEAR_PROBE_NAME} from "./follow-probe-styles"
import type {FollowPosition} from "./follow-step"
import {followStep} from "./follow-step"
import {isReaderScrollIntent} from "./reader-intent"
import {COMPACT_BODY_ATTRIBUTE} from "../compact/compact-styles"

/**
 * 主会话与过程组共用的输出跟随：读者在底部时，内容增长、开合收尾与跟随属性恢复都补一次追赶。
 * 读者自己滚动后暂停，回到底部恢复；过程组体还接受自己的滚动条
 */
export interface CallAppearFollowHandle {
    afterFold: (control: HTMLElement) => void
    dispose: () => void
}

/**
 * 主会话和过程组各自记住读者是否在看末尾，只在探针出现、尺寸变化、跟随属性恢复和开合收尾时请求追赶
 */
export function installCallAppearFollow(): CallAppearFollowHandle {
    const motionScope = motion.createScope("follow", "layout")
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
    const portByScrollerMap = new Map<Element, FollowPort>()
    const portByContentMap = new WeakMap<Element, FollowPort>()
    const groupPortSet = new Set<FollowPort>()
    const pendingPortSet = new Set<FollowPort>()
    const pausedScrollerSet = new WeakSet<HTMLElement>()
    let lastMainSessionId: string | null = null

    const tick = ({time, overloaded}: MotionFrame): void => {
        const folding = isFoldGlideBusy()
        for (const port of pendingPortSet) {
            const {scroller, content} = port
            if (!content.isConnected || !port.following || document.hidden) {
                pendingPortSet.delete(port)
                continue
            }
            // 开合期间布局还在变，收尾后从实际位置重新起步
            if (folding) {
                port.position = null
                continue
            }
            if (scroller.clientHeight === 0 || scroller.closest(DISABLED_GROUP_SELECTOR)) {
                pendingPortSet.delete(port)
                continue
            }
            const top = scroller.scrollTop
            const target = scroller.scrollHeight - scroller.clientHeight
            if (target - top <= 0.5) {
                pendingPortSet.delete(port)
                continue
            }
            const previous = port.position
            if (reducedMotion.matches || overloaded || (previous !== null && time - port.lastFrame > 500)) {
                scroller.scrollTo({top: scroller.scrollHeight, behavior: "instant"})
                pendingPortSet.delete(port)
                continue
            }
            // scrollTop 会按设备像素取整。保留小数位置，避免高刷新率下每帧至少走 1 px
            const position = previous ?? {top, velocity: 0}
            if (Math.abs(position.top - top) > 1) position.top = top
            const elapsed = previous === null ? 0 : time - port.lastFrame
            port.lastFrame = time
            port.position = followStep(position, target, elapsed)
            // 首帧即接管原生 smooth，后续只向下写入，不回拉浏览器已滚过的位置
            const landed = port.position.top >= target
            const nextTop = landed ? scroller.scrollHeight : Math.max(top, port.position.top)
            scroller.scrollTo({top: nextTop, behavior: "instant"})
            if (landed) pendingPortSet.delete(port)
        }
        if (pendingPortSet.size > 0) motionScope.schedule(tick)
    }

    const request = (port: FollowPort): void => {
        if (!port.following || pendingPortSet.has(port) || document.hidden) return
        port.position = null
        pendingPortSet.add(port)
        motionScope.schedule(tick)
    }

    const detach = (port: FollowPort): void => {
        pendingPortSet.delete(port)
        portByScrollerMap.delete(port.scroller)
        groupPortSet.delete(port)
        portByContentMap.delete(port.content)
        port.intentObserver?.disconnect()
        sizes.unobserve(port.content)
        sizes.unobserve(port.scroller)
    }
    const sizes = new ResizeObserver(entries => {
        for (const entry of entries) {
            const port = portByContentMap.get(entry.target) ?? portByScrollerMap.get(entry.target)
            if (port === undefined) continue
            if (!port.content.isConnected || !port.scroller.isConnected) {
                detach(port)
                continue
            }
            request(port)
        }
    })

    const watch = (content: HTMLElement, appearing = false): FollowPort | null => {
        const group = content.matches(PROCESS_CONTENT_SELECTOR)
        const scroller = group ? content.closest<HTMLElement>(PROCESS_BODY_SELECTOR)
            : content.closest<HTMLElement>(CONVERSATION_SCROLL_SELECTOR) ?? content.parentElement
        if (scroller === null) return null
        const previous = portByScrollerMap.get(scroller)
        if (previous?.content === content) return previous
        if (previous !== undefined) detach(previous)
        // 历史过程组可能有数百个，只监听当前运行中的组
        if (group && !content.closest(PROCESS_GROUP_SELECTOR)?.querySelector(LIVE_TITLE_SELECTOR)) return null
        // 新过程开始后不再观察已结束的过程组，避免长会话里旧组一直参与滚动判定
        for (const trackedPort of groupPortSet) {
            if (!trackedPort.content.closest(PROCESS_GROUP_SELECTOR)?.querySelector(LIVE_TITLE_SELECTOR)) detach(trackedPort)
        }
        const sessionId = group ? null
            : content.closest<HTMLElement>(CONVERSATION_SESSION_SELECTOR)?.getAttribute(CONVERSATION_SESSION_ATTRIBUTE) ?? null
        const sessionSwitched = isSessionSwitch(lastMainSessionId, sessionId)
        if (sessionId !== null) lastMainSessionId = sessionId
        // 探针信号晚于第一次排版，第一批思考可能已经撑满组体
        const outerPinned = content.closest(FOLLOWING_TAIL_SELECTOR) !== null
        const newGroup = appearing && outerPinned && !pausedScrollerSet.has(scroller)
        const following = group ? bottomGap(scroller) <= 1 || newGroup : outerPinned || sessionSwitched
        // 切会话时 dsh 会恢复上一次的阅读位置；自动到最底部先占住底，之后尺寸变化继续由这个 port 跟随
        if (sessionSwitched) scroller.scrollTop = scroller.scrollHeight
        const port: FollowPort = {
            content, scroller, following, position: null, lastFrame: 0, intentObserver: null,
            lastTop: scroller.scrollTop,
        }
        // 发送新消息或点击回到底部时，原生跟随可以先于第一次 scroll 恢复。
        // 0.4.0-rc.1 起 data-chat-following-tail 仍挂在 ChatView 的根上，data-conversation-overscroll 已挪到
        // 滚动容器本身，不能再看同一个元素上的属性
        if (!group) {
            port.intentObserver = new MutationObserver(() => {
                if (content.closest(FOLLOWING_TAIL_SELECTOR) === null) return
                port.following = true
                request(port)
            })
            port.intentObserver.observe(scroller, {subtree: true, attributeFilter: [FOLLOWING_TAIL_ATTRIBUTE]})
        }
        if (group) groupPortSet.add(port)
        portByScrollerMap.set(scroller, port)
        portByContentMap.set(content, port)
        sizes.observe(content)
        sizes.observe(scroller)
        return port
    }

    const onAppear = (event: AnimationEvent): void => {
        if (event.animationName !== APPEAR_PROBE_NAME || !(event.target instanceof HTMLElement)) return
        const content = event.target.closest<HTMLElement>(CHAT_FLOW_SELECTOR)
        if (content === null) return
        const port = watch(content, true)
        if (port !== null) request(port)
    }

    // 回到底部的 scroll 事件立即解除暂停，不等下一次内容增长才检查距离
    const onScroll = (event: Event): void => {
        if (!(event.target instanceof HTMLElement)) return
        const port = portByScrollerMap.get(event.target)
        if (port === undefined || port.scroller.clientHeight === 0) return
        const top = port.scroller.scrollTop
        const movedUp = top < port.lastTop - 1
        port.lastTop = top
        if (bottomGap(port.scroller) <= 1) {
            port.following = true
            return
        }
        // 拖动滚动条、定位历史消息和查找结果也可能没有 wheel 事件
        if (movedUp && !isFoldGlideBusy() && !pendingPortSet.has(port)) port.following = false
    }

    const onIntent = (event: Event): void => {
        if (!isReaderScrollIntent(event) || !(event.target instanceof Element)) return
        if (event instanceof WheelEvent && (event.ctrlKey || event.deltaY === 0)) return
        if (event.target.closest('input,textarea,[contenteditable="true"]')) return
        const target = event.target
        const innerBody = target.closest<HTMLElement>(PROCESS_BODY_SELECTOR)
        if (innerBody !== null && !portByScrollerMap.has(innerBody)) pausedScrollerSet.add(innerBody)
        const upward = event instanceof WheelEvent ? event.deltaY < 0
            : event instanceof KeyboardEvent && ["ArrowUp", "PageUp", "Home"].includes(event.key)
        // 分发到轮次滚动区的消息，在 light DOM 中仍是聊天列的子节点。
        if (upward && event.composedPath().some(node => node instanceof HTMLElement
            && node.hasAttribute(COMPACT_BODY_ATTRIBUTE) && node.scrollTop > 0)) return
        for (const port of portByScrollerMap.values()) {
            const {scroller} = port
            if (!scroller.contains(target) && !(event instanceof KeyboardEvent && target === document.body)) continue
            if (scroller.clientHeight === 0 || scroller.scrollHeight <= scroller.clientHeight) continue
            // 组体还能向上滚时，滚轮只交给组体，外层会话保留自己的跟随状态
            if (innerBody !== null && innerBody !== scroller && innerBody.scrollTop > 0 && upward) continue
            if (event.type === "pointerdown") {
                if (target !== scroller || !(event instanceof PointerEvent)) continue
                const left = scroller.getBoundingClientRect().left + scroller.clientLeft
                if (event.clientX >= left && event.clientX < left + scroller.clientWidth) continue
            }
            if (!upward && bottomGap(scroller) <= 1 && event.type !== "pointerdown" && event.type !== "touchmove") continue
            port.following = false
            pendingPortSet.delete(port)
        }
    }

    const afterFold = (control: HTMLElement): void => {
        for (const port of portByScrollerMap.values()) {
            const controlsBody = port.scroller.id !== "" && control.getAttribute("aria-controls") === port.scroller.id
            if (port.scroller.contains(control) || controlsBody) request(port)
        }
    }

    const intentEventTypeList = ["wheel", "keydown", "pointerdown", "touchmove"]
    document.addEventListener("animationstart", onAppear, true)
    document.addEventListener("scroll", onScroll, true)
    for (const type of intentEventTypeList) document.addEventListener(type, onIntent, {capture: true, passive: true})
    document.documentElement.setAttribute(APPEAR_ATTRIBUTE, "")
    for (const content of document.querySelectorAll<HTMLElement>(CHAT_FLOW_SELECTOR)) watch(content)

    const dispose = (): void => {
        motionScope.dispose()
        sizes.disconnect()
        pendingPortSet.clear()
        for (const port of portByScrollerMap.values()) port.intentObserver?.disconnect()
        portByScrollerMap.clear()
        groupPortSet.clear()
        document.removeEventListener("animationstart", onAppear, true)
        document.removeEventListener("scroll", onScroll, true)
        for (const type of intentEventTypeList) document.removeEventListener(type, onIntent, true)
        document.documentElement.removeAttribute(APPEAR_ATTRIBUTE)
    }
    return {afterFold, dispose}
}

interface FollowPort {
    content: HTMLElement
    scroller: HTMLElement
    following: boolean
    position: FollowPosition | null
    lastFrame: number
    lastTop: number
    intentObserver: MutationObserver | null
}

const DISABLED_GROUP_SELECTOR = "[hidden], [" + PROCESS_EXPANDED_MODE_ATTRIBUTE + "]"
const LIVE_TITLE_SELECTOR = "button[data-process-activity] " + SHIMMER_SELECTOR

function bottomGap(scroller: HTMLElement): number {
    return scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
}

export function isSessionSwitch(previousSessionId: string | null, sessionId: string | null): boolean {
    return previousSessionId !== null && sessionId !== null && previousSessionId !== sessionId
}
