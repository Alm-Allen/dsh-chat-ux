/**
 * run_code 程序行在程序跑起来时自动展开，跑完再收回去。准备阶段没有开合控件，等程序离开准备态
 * 之后才有；「完全展开」档没有可点的控件，也跳过
 *
 * 认的都是语义属性：根行的 data-program-call 与 data-state，开合控件是它内部的
 * [data-disclosure-row][data-expandable]，开合状态看 aria-expanded
 *
 * 读者碰过的程序行按阶段让开；程序跑完时只收这一行本次真的跑过的，历史里本来就开着的不动
 *
 * 自动点击走 fold-glide 的高度动画；多个程序行只排队，一行点完等它空闲再点下一行
 *
 * 哪一行变了由 fold-observers 一处盯着，与思考行、过程组共用同一个观察者；这一份只负责把这些行拉回该有的样子
 */

import {
    PROGRAM_CALL_SELECTOR,
    PROGRAM_DONE_STATE,
    RUNNING_STATE,
} from "../../dom-contract"
import {COMPACT_MODE_EVENT, isInsideCompact} from "../compact/compact-styles"
import {isFoldGlideBusy} from "./fold-glide"
import {beginProgrammaticToggle, endProgrammaticToggle, isProgrammaticToggle} from "./programmatic-toggle"

// 程序行的开合控件；只有非准备态且可折叠时才有
const TOGGLE_SELECTOR = "[data-disclosure-row][data-expandable]"

// 等 fold-glide 空闲的轮询间隔：它一次只接一个 intent 或一段高度动画，二十毫秒足够细
const DRAIN_POLL_MS = 20

/**
 * 给整页安装程序行的自动展开与收起。sync 只把给到的这些行排进队列，由 drain 一次一行
 * 交给 fold-glide；dispose 撤掉队列与这一块的读者意图监听
 */
export function installProgramFold(): {
    sync: (programs: readonly HTMLElement[]) => void
    dispose: () => void
} {
    // 读者最后一次碰某个程序行时，这一行处在哪个阶段
    const touchedPhaseMap = new WeakMap<Element, string>()
    // 某个程序行最后一次被尝试切换时处在哪个阶段，所以没引起变化的点击不会被反复重试。
    // 到达目标状态时会清掉，useDisclosure 被 reset 之后同一阶段仍能再展开
    let attemptedPhaseMap = new WeakMap<Element, string>()
    // 这一行本次跑过 running；只有这样的行跑完后才自动收起
    let seenRunning = new WeakSet<Element>()
    // 等 fold-glide 空闲再逐行处理的程序行；同一个行重复进来只留一份
    const queuedPrograms = new Set<HTMLElement>()
    // 排上的下一轮 drain
    let drainTimer: number | null = null
    let disposed = false
    let compact = false

    function clearQueue(): void {
        if (drainTimer !== null) window.clearTimeout(drainTimer)
        drainTimer = null
        queuedPrograms.clear()
    }

    function scheduleDrain(delay: number): void {
        if (disposed || compact || drainTimer !== null) return
        drainTimer = window.setTimeout(() => {
            drainTimer = null
            drain()
        }, delay)
    }

    // 一次只点一行：点击后 fold-glide 要么在等 React 挂展开体，要么在跑高度动画，
    // 等它空闲再处理下一行，避免第二个点击取消第一个 intent 或被 shutting 吞掉
    function drain(): void {
        if (disposed || compact) return
        if (isFoldGlideBusy()) {
            scheduleDrain(DRAIN_POLL_MS)
            return
        }
        while (!disposed && !isFoldGlideBusy()) {
            const next = queuedPrograms.values().next()
            if (next.done) return
            const program = next.value
            queuedPrograms.delete(program)
            // 收集与点击之间隔了队列，这中间行可能已经被摘掉
            if (!program.isConnected) continue
            // 等待期间阶段、读者的意图或开合状态都可能变了，点之前重新读一遍
            const phase = program.getAttribute("data-state") ?? ""
            if (phase === RUNNING_STATE) seenRunning.add(program)
            // 准备态、出错与中断都不动；这里只认跑起来与跑完两种
            if (phase !== RUNNING_STATE && phase !== PROGRAM_DONE_STATE) {
                attemptedPhaseMap.delete(program)
                continue
            }
            // 这个阶段里读者已经决定过这一行的开合，别碰它
            if (touchedPhaseMap.get(program) === phase) continue
            const control = program.querySelector(TOGGLE_SELECTOR)
            if (!(control instanceof HTMLElement)) continue
            const expanded = control.getAttribute("aria-expanded")
            const shouldOpen = phase === RUNNING_STATE && expanded === "false"
            const shouldClose = phase === PROGRAM_DONE_STATE && expanded === "true" && seenRunning.has(program)
            // 已经达到目标状态，就把上一次尝试的记号清掉：之后 useDisclosure 被 reset、
            // 或从「完全展开」档切回来时，同一 running 阶段还要能再自动打开
            if (!shouldOpen && !shouldClose) {
                attemptedPhaseMap.delete(program)
                continue
            }
            // 一次没引起变化的点击，下一次也不会引起变化
            if (attemptedPhaseMap.get(program) === phase) continue
            attemptedPhaseMap.set(program, phase)
            // 程序行的开合控件是整行那个 div，通常不会拿到焦点；仍按过程组头的处理方式保底，
            // 免得 dsh 的 focus() 把读者手里的焦点带走。滚动交给 fold-glide 的 handBackFollow
            const previousFocus = document.activeElement
            // 这一次点击是本模块派的，读者意图那一侧不该把它当成读者的动作
            beginProgrammaticToggle()
            try {
                control.click()
            } finally {
                endProgrammaticToggle()
            }
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
                previousFocus.focus({preventScroll: true})
            }
            if (document.activeElement === control) control.blur()
            // 点击之后 intent 或高度动画才刚起，等 isFoldGlideBusy 落回 false 再处理下一行
            scheduleDrain(DRAIN_POLL_MS)
            return
        }
        if (!disposed) scheduleDrain(DRAIN_POLL_MS)
    }

    // 把给到的这些程序行排进队列；真正的点击由 drain 一行一行做
    const syncPrograms = (programs: Iterable<HTMLElement>): void => {
        if (compact) return
        for (const program of programs) {
            if (!program.isConnected) continue
            const phase = program.getAttribute("data-state") ?? ""
            if (phase === RUNNING_STATE) seenRunning.add(program)
            if (phase !== RUNNING_STATE && phase !== PROGRAM_DONE_STATE) continue
            // 这个阶段里读者已经决定过这一行的开合，别碰它
            if (touchedPhaseMap.get(program) === phase) continue
            queuedPrograms.add(program)
        }
        if (queuedPrograms.size > 0) scheduleDrain(0)
    }

    // 记住是读者、而不是本模块刚刚决定了程序行的开合
    const rememberReaderTouched = (event: Event): void => {
        if (isProgrammaticToggle()) return
        const target = event.target
        if (!(target instanceof Element)) return
        // 一次点击可能落在嵌套的程序行里：外层同样算读者动过，不能等外层跑完再把它收起来
        let program = target.closest(PROGRAM_CALL_SELECTOR)
        while (program !== null) {
            touchedPhaseMap.set(program, program.getAttribute("data-state") ?? "")
            program = program.parentElement?.closest(PROGRAM_CALL_SELECTOR) ?? null
        }
    }

    // 简洁档只保留手动选择。取消已排队的点击，切回时也不补收在简洁档结束的程序。
    const syncMode = (): void => {
        compact = isInsideCompact(document.documentElement)
        if (compact) {
            clearQueue()
            attemptedPhaseMap = new WeakMap()
            seenRunning = new WeakSet()
            return
        }
        syncPrograms(document.querySelectorAll<HTMLElement>(PROGRAM_CALL_SELECTOR))
    }
    document.addEventListener("click", rememberReaderTouched, true)
    document.addEventListener("keydown", rememberReaderTouched, true)
    document.addEventListener(COMPACT_MODE_EVENT, syncMode)
    syncMode()

    return {
        sync: syncPrograms,
        dispose: () => {
            disposed = true
            clearQueue()
            document.removeEventListener(COMPACT_MODE_EVENT, syncMode)
            document.removeEventListener("click", rememberReaderTouched, true)
            document.removeEventListener("keydown", rememberReaderTouched, true)
        },
    }
}
