import {motion} from "./scheduler"

/**
 * 把非关键 DOM 装饰放进浏览器空闲片段，避免与宿主的会话渲染争同一帧。
 */
export interface IdleDeadlineLike {
    readonly didTimeout: boolean
    timeRemaining: () => number
}

export interface IdleLoop {
    schedule: () => void
    dispose: () => void
}

interface IdleWindow {
    requestIdleCallback?: (callback: (deadline: IdleDeadlineLike) => void, options?: {timeout: number}) => number
    cancelIdleCallback?: (handle: number) => void
}

export function createIdleLoop(runSlice: (deadline: IdleDeadlineLike) => boolean, timeout: number): IdleLoop {
    const idleWindow = window as unknown as IdleWindow
    const scope = motion.createScope("idle-work", "decoration")
    let idleHandle: number | null = null
    let fallbackHandle: number | null = null
    let disposed = false

    const schedule = (): void => {
        if (disposed || idleHandle !== null || fallbackHandle !== null) return
        if (motion.backgroundPaused()) {
            scope.schedule(schedule)
            return
        }
        if (idleWindow.requestIdleCallback !== undefined) {
            idleHandle = idleWindow.requestIdleCallback(run, {timeout})
        } else {
            fallbackHandle = window.setTimeout(() => run({didTimeout: true, timeRemaining: () => 0}), 16)
        }
    }
    const run = (deadline: IdleDeadlineLike): void => {
        idleHandle = null
        fallbackHandle = null
        if (disposed) return
        // 已经交给浏览器的空闲回调也要让路，恢复时重新申请可用的空闲片段。
        if (motion.backgroundPaused() || runSlice(deadline)) schedule()
    }

    return {
        schedule,
        dispose: () => {
            disposed = true
            scope.dispose()
            if (idleHandle !== null) idleWindow.cancelIdleCallback?.(idleHandle)
            if (fallbackHandle !== null) window.clearTimeout(fallbackHandle)
            idleHandle = null
            fallbackHandle = null
        },
    }
}

interface ElementScanFrame {
    element: Element
    nextChildIndex: number
    visited: boolean
}

export interface ReverseElementScanner {
    enqueue: (root: Element) => void
    step: () => boolean
    hasPending: () => boolean
    clear: () => void
}

/** 从最新挂载的根节点和最后一个子节点开始，逐个暴露元素供调用方筛选。 */
export function createReverseElementScanner(visit: (element: Element) => void): ReverseElementScanner {
    const frameStack: ElementScanFrame[] = []

    const step = (): boolean => {
        while (frameStack.length > 0) {
            const frame = frameStack[frameStack.length - 1]
            if (frame === undefined) return false
            if (!frame.visited) {
                frame.visited = true
                visit(frame.element)
                return true
            }
            if (frame.nextChildIndex < 0) {
                frameStack.pop()
                continue
            }
            const child = frame.element.children.item(frame.nextChildIndex)
            frame.nextChildIndex -= 1
            if (child !== null) {
                frameStack.push({element: child, nextChildIndex: child.childElementCount - 1, visited: false})
            }
        }
        return false
    }

    return {
        enqueue: root => frameStack.push({element: root, nextChildIndex: root.childElementCount - 1, visited: false}),
        step,
        hasPending: () => frameStack.length > 0,
        clear: () => frameStack.length = 0,
    }
}
