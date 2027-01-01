/** 简洁组头的文字直接更新，只在整行切换时上下滑动。 */
import type {ActivityFrame} from "./activity"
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
    update: (frame: ActivityFrame) => void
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

    container.appendChild(icon)
    container.appendChild(line)
    const releaseIcon = playback.mount(icon, turnStart)

    let disposed = false
    let currentLineKey: string | null = null
    let displayedText = ""
    let lastKeyChangeAt = Number.NEGATIVE_INFINITY
    let ghost: HTMLSpanElement | null = null
    let ghostTimer = 0
    let snapTimer = 0
    let countElement: HTMLSpanElement | null = null
    let addElement: HTMLSpanElement | null = null
    let removeElement: HTMLSpanElement | null = null
    let shownAdded: number | undefined
    let shownRemoved: number | undefined
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)")
    let lineResizeObserver: ResizeObserver | null = null

    const replaceContent = (nextText: string, instant: boolean): void => {
        const nextContent = doc.createElement("span")
        nextContent.setAttribute(COMPACT_ATTRIBUTE.content, "")
        if (instant) nextContent.setAttribute(COMPACT_ATTRIBUTE.instant, "")
        const textNode = doc.createTextNode(nextText)
        nextContent.appendChild(textNode)
        track.replaceChild(nextContent, content)
        content = nextContent
        baseText = textNode
    }

    const measureLine = (): void => {
        if (disposed) return
        const lineWidth = line.getBoundingClientRect().width
        const trackWidth = track.getBoundingClientRect().width
        // 容器还没挂上或正被折叠时宽度为 0，先保留现状，等尺寸恢复后再量
        if (!(lineWidth > 0)) return
        if (trackWidth - lineWidth <= 0.5) {
            line.removeAttribute(COMPACT_ATTRIBUTE.overflow)
            track.style.transform = "translateX(0px)"
            return
        }
        line.setAttribute(COMPACT_ATTRIBUTE.overflow, "true")
        const shift = Math.max(0, trackWidth - lineWidth + COMPACT_LINE_TAIL_CLEARANCE_PX)
        track.style.transform = `translateX(${-shift.toFixed(2)}px)`
    }

    const syncCounts = (nextAdded: number | undefined, nextRemoved: number | undefined): boolean => {
        const added = normalizeCount(nextAdded)
        const removed = normalizeCount(nextRemoved)
        if (added === shownAdded && removed === shownRemoved) return false
        shownAdded = added
        shownRemoved = removed
        if (added === undefined && removed === undefined) {
            countElement?.remove()
            countElement = null
            addElement = null
            removeElement = null
            return true
        }
        if (countElement === null) {
            countElement = doc.createElement("span")
            countElement.setAttribute(COMPACT_ATTRIBUTE.count, "")
            container.appendChild(countElement)
        }
        if (added === undefined) {
            addElement?.remove()
            addElement = null
        } else {
            if (addElement === null) {
                addElement = doc.createElement("span")
                addElement.setAttribute(COMPACT_ATTRIBUTE.added, "")
                if (removeElement === null) countElement.appendChild(addElement)
                else countElement.insertBefore(addElement, removeElement)
            }
            addElement.textContent = `+${added}`
        }
        if (removed === undefined) {
            removeElement?.remove()
            removeElement = null
        } else {
            if (removeElement === null) {
                removeElement = doc.createElement("span")
                removeElement.setAttribute(COMPACT_ATTRIBUTE.removed, "")
                countElement.appendChild(removeElement)
            }
            removeElement.textContent = `-${removed}`
        }
        return true
    }

    const snapTrack = (): void => {
        track.setAttribute(COMPACT_ATTRIBUTE.snap, "")
        if (snapTimer !== 0) win.clearTimeout(snapTimer)
        snapTimer = win.setTimeout(() => {
            snapTimer = 0
            if (disposed) return
            track.removeAttribute(COMPACT_ATTRIBUTE.snap)
        }, COMPACT_SNAP_MS)
    }

    const changeLine = (nextText: string, nextKey: string): void => {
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
        const slide = !reduced.matches && !burst && displayedText !== "" && nextText !== ""
        if (slide) {
            const ghostElement = doc.createElement("span")
            ghostElement.setAttribute(COMPACT_ATTRIBUTE.ghost, "")
            ghostElement.toggleAttribute(COMPACT_ATTRIBUTE.thinking, content.hasAttribute(COMPACT_ATTRIBUTE.thinking))
            ghostElement.setAttribute("aria-hidden", "true")
            ghostElement.style.transform = track.style.transform === "" ? "translateX(0px)" : track.style.transform
            ghostElement.textContent = baseText.data
            line.appendChild(ghostElement)
            ghost = ghostElement
            ghostTimer = win.setTimeout(() => {
                ghostTimer = 0
                if (ghost === ghostElement) ghost = null
                ghostElement.remove()
            }, COMPACT_GHOST_MS)
        }
        snapTrack()
        replaceContent(nextText, !slide)
        displayedText = nextText
        currentLineKey = nextKey
        lastKeyChangeAt = now
        if (!lineResizeObserver) measureLine()
    }

    const update = ({text, lineKey, kind, added, removed}: ActivityFrame): void => {
        if (disposed) return
        const nextText = normalizeSingleLine(text)
        const countsChanged = syncCounts(added, removed)
        if (currentLineKey !== lineKey) changeLine(nextText, lineKey)
        content.toggleAttribute(COMPACT_ATTRIBUTE.thinking, kind === "thinking")
        if (nextText === displayedText) {
            if (countsChanged && !lineResizeObserver) measureLine()
            return
        }
        const tail = appendedTail(displayedText, nextText)
        // 只保留一个文本节点。缓冲区让定长尾窗仍能平滑左移，超过上限就回收。
        if (tail !== undefined && baseText.length + tail.length <= nextText.length + 80) {
            baseText.appendData(tail)
        } else {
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
        releaseIcon()
        lineResizeObserver?.disconnect()
        win.removeEventListener("resize", measureLine)
        doc.fonts?.removeEventListener("loadingdone", measureLine)
        if (ghostTimer !== 0) win.clearTimeout(ghostTimer)
        if (snapTimer !== 0) win.clearTimeout(snapTimer)
        icon.remove()
        line.remove()
        countElement?.remove()
        countElement = null
        addElement = null
        removeElement = null
    }

    return {update, dispose}
}

function normalizeSingleLine(text: string): string {
    return text
        .replace(/[\r\n\t\f\v\u2028\u2029]+/g, " ")
        .replace(/[\u0000-\u0008\u000e-\u001f]/g, "")
        .trim()
}

function normalizeCount(value: number | undefined): number | undefined {
    if (value === undefined || !Number.isFinite(value)) return undefined
    return Math.max(0, Math.trunc(value))
}
