/** 同一页面共用一条帧队列。只安排 JS 工作，原生动画仍由浏览器推进 */
export const motion = createMotionScheduler()

export type MotionScope = ReturnType<typeof motion.createScope>
export type MotionFrame = {
    time: number
    busy: boolean
    overloaded: boolean
}

export function createMotionScheduler() {
    const pendingJobSet = new Set<FrameJob>()
    let frameHandle: number | null = null
    let previousFrameTime: number | null = null
    let slowFrameCount = 0
    let recoverAtTime = 0
    let deferUntil = 0
    let pauseCount = 0

    const backgroundPaused = (): boolean => pauseCount > 0

    // 每次提交只释放自己的暂停。等待回显期间没有交互任务就不排空帧。
    const pauseBackground = (): (() => void) => {
        pauseCount++
        let released = false
        return () => {
            if (released) return
            released = true
            pauseCount--
            if (backgroundPaused() || !pendingJobSet.size || frameHandle !== null) return
            frameHandle = requestAnimationFrame(flushFrame)
        }
    }

    // 只延后装饰帧，保留队列去重和卸载取消；没有任务时不为倒计时单独排帧。
    const deferDecorations = (duration: number): void => {
        deferUntil = Math.max(deferUntil, performance.now() + duration)
    }

    const flushFrame = (time: number): void => {
        frameHandle = null
        const gap = previousFrameTime === null ? 0 : time - previousFrameTime
        previousFrameTime = time
        // 窗口恢复和单次长帧不触发降级，空闲时也不为采样单独排帧
        slowFrameCount = gap > SLOW_FRAME_MS && gap < STALL_FRAME_MS ? slowFrameCount + 1 : 0
        if (slowFrameCount >= SLOW_FRAME_COUNT) recoverAtTime = time + RECOVER_MS
        const jobList = [...pendingJobSet].sort((a, b) => a.scheduleOrder - b.scheduleOrder)
        const motionFrame = {
            time,
            busy: slowFrameCount >= BUSY_FRAME_COUNT || jobList.some(job => job.priority === "interaction"),
            overloaded: time < recoverAtTime,
        }
        for (const job of jobList) {
            if (backgroundPaused() && job.priority !== "interaction") continue
            if (job.priority === "decoration" && time < deferUntil) continue
            if (!pendingJobSet.delete(job)) continue
            job.jobByRunMap.delete(job.run)
            try {
                job.run(motionFrame)
            } catch (error) {
                console.error("[chat-ux] 动效执行失败", job.scopeName, error)
            }
        }
        if (pendingJobSet.size === 0 || (backgroundPaused() && frameHandle === null)) {
            previousFrameTime = null
            slowFrameCount = 0
        } else if (frameHandle === null) {
            frameHandle = requestAnimationFrame(flushFrame)
        }
    }

    function createScope(scopeName: string, priority: Priority) {
        const jobByRunMap = new Map<FrameTask, FrameJob>()
        let disposed = false

        // 同一回调只登记一次。执行中再次登记的任务留到下一帧
        const schedule = (run: FrameTask, phase: Phase = "mutate"): void => {
            if (disposed || jobByRunMap.has(run)) return
            const scheduleOrder = phaseList.indexOf(phase) * priorityList.length + priorityList.indexOf(priority)
            const job = {scopeName, priority, scheduleOrder, run, jobByRunMap}
            jobByRunMap.set(run, job)
            pendingJobSet.add(job)
            if (backgroundPaused() && priority !== "interaction") return
            if (frameHandle === null) frameHandle = requestAnimationFrame(flushFrame)
        }
        const dispose = (): void => {
            disposed = true
            for (const job of jobByRunMap.values()) pendingJobSet.delete(job)
            jobByRunMap.clear()
            if (pendingJobSet.size !== 0 || frameHandle === null) return
            cancelAnimationFrame(frameHandle)
            frameHandle = null
            previousFrameTime = null
            slowFrameCount = 0
        }
        return {schedule, dispose}
    }
    // CSS 动画只在新数字进场时读取压力状态，不为它们单独排帧
    const overloaded = (): boolean => performance.now() < recoverAtTime
    return {createScope, deferDecorations, pauseBackground, backgroundPaused, overloaded}
}

// 连续多少个慢帧开始降级，以及降级后保持多久
const SLOW_FRAME_MS = 32
const STALL_FRAME_MS = 500
const SLOW_FRAME_COUNT = 3
const RECOVER_MS = 400
// 两个慢帧或有一个交互任务时，本帧已经算繁忙
const BUSY_FRAME_COUNT = 2
const phaseList = ["measure", "update", "mutate"] as const
const priorityList = ["interaction", "layout", "decoration"] as const
type Priority = typeof priorityList[number]
type Phase = typeof phaseList[number]
type FrameTask = (frame: MotionFrame) => void
interface FrameJob {
    scopeName: string
    priority: Priority
    scheduleOrder: number
    run: FrameTask
    jobByRunMap: Map<FrameTask, FrameJob>
}
