import {followStep} from "../follow/follow-step"
import {motion, type MotionFrame} from "../motion/scheduler"
import {activityLabel, type ActivityFrame, type ToolActivity} from "./activity"
import {createCompactCounts} from "./counts"
import type {createWhalePlayback} from "./whale-playback"
import {appendedTail} from "./motion-text"
import {
    COMPACT_ATTRIBUTE,
    COMPACT_BURST_MS,
    COMPACT_GHOST_MS,
    COMPACT_LINE_TAIL_CLEARANCE_PX,
    COMPACT_SNAP_MS,
} from "./motion-styles"

export {COMPACT_MOTION_CSS} from "./motion-styles"

export interface CompactMotionHandle {
    update: (frame: ActivityFrame, interval?: number) => void
    dispose: () => void
}

export function mountCompactMotion(
    container: HTMLElement,
    turnStart: number | null,
    playback: ReturnType<typeof createWhalePlayback>,
): CompactMotionHandle {
    const doc = container.ownerDocument
    const win = doc.defaultView ?? window

    // 图标
    const icon = doc.createElement("span")
    icon.setAttribute(COMPACT_ATTRIBUTE.icon, "")
    icon.setAttribute("aria-hidden", "true")

    const toolIcon = doc.createElementNS(SVG_NS, "svg")
    toolIcon.setAttribute("aria-hidden", "true")
    toolIcon.style.cssText = "display:none;flex:none;width:14px;height:14px;margin-inline-end:5px"
    let currentSymbol: Element | null | undefined

    // 单行文字
    const line = doc.createElement("span")
    line.setAttribute(COMPACT_ATTRIBUTE.line, "")
    const track = doc.createElement("span")
    track.setAttribute(COMPACT_ATTRIBUTE.track, "")
    track.style.transform = "translateX(0px)"
    let content = doc.createElement("span")
    content.setAttribute(COMPACT_ATTRIBUTE.content, "")
    let baseText = doc.createTextNode("")
    content.appendChild(baseText)
    track.appendChild(content)
    line.appendChild(track)

    container.append(icon, toolIcon, line)
    const releaseIcon = playback.mount(icon, turnStart)

    let disposed = false
    let currentLineKey: string | null = null
    let displayedText = ""
    let lastKeyChangeAt = Number.NEGATIVE_INFINITY
    let ghost: HTMLSpanElement | null = null
    let ghostTimer = 0
    let snapTimer = 0
    let counts = createCompactCounts(content)
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)")
    let lineResizeObserver: ResizeObserver | null = null

    const replaceContent = (nextText: string, instant: boolean): void => {
        const nextContent = doc.createElement("span")
        nextContent.setAttribute(COMPACT_ATTRIBUTE.content, "")
        if (instant) nextContent.setAttribute(COMPACT_ATTRIBUTE.instant, "")
        const textNode = doc.createTextNode(nextText)
        nextContent.appendChild(textNode)
        counts.dispose()
        track.replaceChild(nextContent, content)
        content = nextContent
        counts = createCompactCounts(content)
        baseText = textNode
    }

    const scope = motion.createScope("compact-thinking", "decoration")
    let position = {top: 0, velocity: 0}
    let target = 0
    let previousTime = 0
    let thinking = false
    let reset = true
    let trimmed = false
    const glide = ({time}: MotionFrame): void => {
        if (position.top === target) return
        const elapsed = previousTime ? time - previousTime : 16
        previousTime = time
        // 文字已按帧释放，不再截断落后距离，否则宽字符大块到达时仍会跳过一段。
        position = reduced.matches ? {top: target, velocity: 0} : followStep(position, target, elapsed, Infinity)
        if (position.top === target) previousTime = 0
        track.style.transform = `translateX(${-position.top.toFixed(2)}px)`
        if (position.top !== target) scope.schedule(glide)
    }

    const measureLine = (): void => {
        if (disposed) return
        const lineWidth = line.getBoundingClientRect().width
        if (!(lineWidth > 0)) return
        const overflow = track.getBoundingClientRect().width - lineWidth
        const shift = overflow > 0.5 ? overflow + COMPACT_LINE_TAIL_CLEARANCE_PX : 0
        if (shift > 0) line.setAttribute(COMPACT_ATTRIBUTE.overflow, "true")
        else line.removeAttribute(COMPACT_ATTRIBUTE.overflow)
        // 尾窗回收时坐标原点也左移，保留尚未追完的距离和速度。
        if (trimmed) position.top = Math.max(0, shift - (target - position.top))
        trimmed = false
        target = shift
        if (reset || !thinking || reduced.matches || position.top >= target) {
            reset = false
            previousTime = 0
            position = {top: target, velocity: 0}
        }
        track.style.transform = `translateX(${-position.top.toFixed(2)}px)`
        if (position.top !== target) scope.schedule(glide)
    }

    const snapTrack = (): void => {
        track.setAttribute(COMPACT_ATTRIBUTE.snap, "")
        if (snapTimer !== 0) win.clearTimeout(snapTimer)
        snapTimer = win.setTimeout(() => {
            snapTimer = 0
            if (disposed) return
            if (!thinking) track.removeAttribute(COMPACT_ATTRIBUTE.snap)
        }, COMPACT_SNAP_MS)
    }

    const changeLine = (nextText: string, nextKey: string, interval?: number): void => {
        const now = win.performance.now()
        const burst = now - lastKeyChangeAt < COMPACT_BURST_MS
        if (ghost !== null) {
            ghost.remove()
            ghost = null
        }
        if (ghostTimer !== 0) {
            win.clearTimeout(ghostTimer)
            ghostTimer = 0
        }
        const slide = !reduced.matches && (!burst || interval !== undefined) && displayedText !== "" && nextText !== ""
        if (interval === undefined) {
            line.style.removeProperty("--dsh-chat-ux-line-duration")
            line.style.removeProperty("--dsh-chat-ux-line-easing")
        } else {
            line.style.setProperty("--dsh-chat-ux-line-duration", `${Math.min(110, interval)}ms`)
            line.style.setProperty("--dsh-chat-ux-line-easing", interval <= 110 ? "linear" : "ease-out")
        }
        if (slide) {
            // 退场保留这一行最后的文字和读数，不把旧数字轮挂到下一次调用上。
            const ghostElement = content.cloneNode(true) as HTMLSpanElement
            ghostElement.removeAttribute(COMPACT_ATTRIBUTE.content)
            ghostElement.setAttribute(COMPACT_ATTRIBUTE.ghost, "")
            ghostElement.setAttribute("aria-hidden", "true")
            ghostElement.style.transform = track.style.transform === "" ? "translateX(0px)" : track.style.transform
            line.appendChild(ghostElement)
            ghost = ghostElement
            ghostTimer = win.setTimeout(() => {
                ghostTimer = 0
                if (ghost === ghostElement) ghost = null
                ghostElement.remove()
            }, interval === undefined ? COMPACT_GHOST_MS : Math.min(110, interval) + 24)
        }
        reset = true
        snapTrack()
        replaceContent(nextText, !slide)
        displayedText = nextText
        currentLineKey = nextKey
        lastKeyChangeAt = now
        measureLine()
    }

    const update = (frame: ActivityFrame, interval?: number): void => {
        if (disposed) return
        const {lineKey, kind, added, removed, icon: activity, failed} = frame
        const glyph = activity ? TOOL_GLYPHS[activity] : undefined
        const symbol = glyph ? doc.getElementById(`dsw-icon-${failed ? "warning-outline" : glyph}-regular`) : undefined
        if (symbol !== currentSymbol) {
            currentSymbol = symbol
            toolIcon.replaceChildren()
            toolIcon.style.display = symbol ? "block" : "none"
            if (symbol) {
                // 文档级 <use> 不能跨 ShadowRoot 引用主题图集，只把当前图标带进组头。
                const local = symbol.cloneNode(true) as Element
                local.id = "dsh-chat-ux-compact-glyph"
                const use = doc.createElementNS(SVG_NS, "use")
                use.setAttribute("href", "#" + local.id)
                toolIcon.append(local, use)
            }
        }
        const nextText = normalizeSingleLine(activityLabel(frame, !symbol))
        thinking = kind === "thinking"
        if (currentLineKey !== lineKey) changeLine(nextText, lineKey, interval)
        const countsChanged = counts.update(added, removed)
        content.toggleAttribute(COMPACT_ATTRIBUTE.thinking, thinking || kind === "idle")
        if (nextText === displayedText) {
            if (countsChanged && !lineResizeObserver) measureLine()
            return
        }
        const tail = appendedTail(displayedText, nextText)
        // 只保留一个文本节点。缓冲区让定长尾窗仍能平滑左移，超过上限就回收。
        if (tail !== undefined && baseText.length + tail.length <= nextText.length + 80) {
            baseText.appendData(tail)
        } else {
            trimmed = thinking && tail !== undefined
            reset = !trimmed
            snapTrack()
            baseText.data = nextText
        }
        displayedText = nextText
        if (!lineResizeObserver) measureLine()
    }

    if (typeof ResizeObserver === "function") {
        lineResizeObserver = new ResizeObserver(measureLine)
        lineResizeObserver.observe(line)
        lineResizeObserver.observe(track)
    } else {
        win.addEventListener("resize", measureLine)
    }
    doc.fonts?.addEventListener("loadingdone", measureLine)

    const dispose = (): void => {
        if (disposed) return
        disposed = true
        scope.dispose()
        releaseIcon()
        lineResizeObserver?.disconnect()
        win.removeEventListener("resize", measureLine)
        doc.fonts?.removeEventListener("loadingdone", measureLine)
        if (ghostTimer !== 0) win.clearTimeout(ghostTimer)
        if (snapTimer !== 0) win.clearTimeout(snapTimer)
        icon.remove()
        toolIcon.remove()
        line.remove()
        counts.dispose()
    }

    return {update, dispose}
}

function normalizeSingleLine(text: string): string {
    return text
        .replace(/[\r\n\t\f\v\u2028\u2029]+/g, " ")
        .replace(/[\u0000-\u0008\u000e-\u001f]/g, "")
        .trim()
}

const TOOL_GLYPHS: Record<ToolActivity, string> = {
    read: "browse-outline", readImage: "browse-outline", search: "search-outline",
    edit: "edit-outline", write: "edit-outline", commands: "api-outline", code: "code-outline",
    webSearch: "globe-outline", webFetch: "browse-outline", subagents: "agents-outline",
    plan: "plan-outline", questions: "question-outline", tools: "sparkle",
}

const SVG_NS = "http://www.w3.org/2000/svg"
