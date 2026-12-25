/**
 * run_code 程序行头部的 ×N：认出数量，把原文本让开，在同一位置挂上 DigitReel
 *
 * 数量不是座位，也没有独立属性；只认 disclosure row 里第一段形状为 ×N 的文本。
 * 观察器在空闲片段里更新数量，保留同一棵 React 树，不从 0 重播
 */
import {CHAT_FLOW_SELECTOR, DISCLOSURE_ROW_SELECTOR, PROGRAM_CALL_SELECTOR} from "../../dom-contract"
import {createIdleLoop, createReverseElementScanner, type IdleDeadlineLike} from "../motion/idle-work"
import {paintReel, releaseReel} from "../reel/reel-host"
import {REEL_HOST_CLASS} from "../reel/reel-styles"
import {PROGRAM_COUNT_PATTERN} from "./program-count-text"
import {PROGRAM_COUNT_ATTRIBUTE, PROGRAM_COUNT_HOST_ATTRIBUTE} from "./program-count-styles"

/**
 * 装上程序行数量的数字轮。返回卸载函数：撤掉观察器、React 树和所有标记
 */
export function installProgramCountReel(): () => void {
    // 每个程序行当前接管的数量文本；WeakMap 只用来按程序行取，卸载靠 observedProgramSet 遍历
    const readingByProgramMap = new WeakMap<HTMLElement, HTMLElement>()
    // 数量被 React 摘掉后 parentElement 已经是 null，释放时得靠这一份记住当初挂在哪
    const hostByProgramMap = new WeakMap<HTMLElement, HTMLElement>()
    const observedProgramSet = new Set<HTMLElement>()
    const pendingProgramSet = new Set<HTMLElement>()
    const pendingProgramStack: HTMLElement[] = []

    const releaseProgram = (program: HTMLElement): void => {
        const reading = readingByProgramMap.get(program)
        const host = hostByProgramMap.get(program)
        readingByProgramMap.delete(program)
        hostByProgramMap.delete(program)
        observedProgramSet.delete(program)
        pendingProgramSet.delete(program)
        if (reading === undefined) return
        host?.removeAttribute(PROGRAM_COUNT_HOST_ATTRIBUTE)
        reading.removeAttribute(PROGRAM_COUNT_ATTRIBUTE)
        releaseReel(reading, host ?? null)
    }

    const paintProgram = (program: HTMLElement): void => {
        if (!program.isConnected) {
            releaseProgram(program)
            return
        }
        const reading = findCountReading(program)
        if (reading === null) {
            releaseProgram(program)
            return
        }
        const previous = readingByProgramMap.get(program)
        if (previous !== undefined && previous !== reading) {
            const previousHost = hostByProgramMap.get(program)
            previousHost?.removeAttribute(PROGRAM_COUNT_HOST_ATTRIBUTE)
            previous.removeAttribute(PROGRAM_COUNT_ATTRIBUTE)
            releaseReel(previous, previousHost ?? null)
            readingByProgramMap.delete(program)
            hostByProgramMap.delete(program)
        }
        const host = reading.parentElement
        if (host === null) {
            releaseProgram(program)
            return
        }
        const text = reading.textContent?.trim() ?? ""
        if (!PROGRAM_COUNT_PATTERN.test(text)) {
            releaseProgram(program)
            return
        }
        reading.setAttribute(PROGRAM_COUNT_ATTRIBUTE, "")
        readingByProgramMap.set(program, reading)
        observedProgramSet.add(program)
        const painted = paintReel(host, reading, text, {
            pattern: PROGRAM_COUNT_PATTERN,
            prefix: "×",
            suffix: "",
            before: true,
        })
        if (!painted) {
            releaseProgram(program)
            return
        }
        hostByProgramMap.set(program, host)
        host.setAttribute(PROGRAM_COUNT_HOST_ATTRIBUTE, "")
        const reelHost = host.querySelector<HTMLElement>("." + REEL_HOST_CLASS)
        if (reelHost !== null) {
            reelHost.style.setProperty("--dsh-chat-ux-program-count-left", reading.offsetLeft + "px")
        }
    }

    let idleLoop: ReturnType<typeof createIdleLoop>
    const schedule = (program: HTMLElement): void => {
        if (!program.isConnected || pendingProgramSet.has(program)) return
        pendingProgramSet.add(program)
        pendingProgramStack.push(program)
        idleLoop.schedule()
    }
    const scanner = createReverseElementScanner(element => {
        if (!(element instanceof HTMLElement) || !element.matches(PROGRAM_CALL_SELECTOR)) return
        if (element.isConnected) schedule(element)
        else releaseProgram(element)
    })
    function flushIdle(deadline: IdleDeadlineLike): boolean {
        const startedAt = performance.now()
        const hasTime = (): boolean => performance.now() - startedAt < MAX_IDLE_SLICE_MS
            && (deadline.didTimeout || deadline.timeRemaining() > MIN_IDLE_REMAINING_MS)
        let candidateCount = 0
        let paintedCount = 0
        const paintPendingPrograms = (): void => {
            while (pendingProgramStack.length > 0
                && candidateCount < MAX_PROGRAM_CANDIDATES_PER_SLICE
                && paintedCount < MAX_PROGRAMS_PER_SLICE && hasTime()) {
                const program = pendingProgramStack.pop()
                candidateCount += 1
                if (program === undefined || !pendingProgramSet.delete(program)) continue
                if (!program.isConnected) {
                    releaseProgram(program)
                    continue
                }
                paintProgram(program)
                paintedCount += 1
            }
        }
        paintPendingPrograms()
        let scannedElementCount = 0
        while (scanner.hasPending() && scannedElementCount < MAX_SCAN_STEPS_PER_SLICE && hasTime()) {
            scanner.step()
            scannedElementCount += 1
        }
        if (hasTime()) paintPendingPrograms()
        if (pendingProgramSet.size === 0) pendingProgramStack.length = 0
        return pendingProgramSet.size > 0 || scanner.hasPending()
    }
    idleLoop = createIdleLoop(flushIdle, IDLE_CALLBACK_TIMEOUT_MS)

    const observer = new MutationObserver((records) => {
        for (const record of records) {
            // 标题宽度、数量宽度、描述变化都可能改变数量的 offsetLeft；排到空闲片段再量
            if (record.type === "characterData") {
                const parent = record.target.parentElement
                const program = parent?.closest<HTMLElement>(PROGRAM_CALL_SELECTOR) ?? null
                if (program !== null) schedule(program)
                continue
            }
            const target = record.target instanceof Element ? record.target : record.target.parentElement
            const program = target?.closest<HTMLElement>(PROGRAM_CALL_SELECTOR) ?? null
            if (program !== null) schedule(program)
            for (const node of record.removedNodes) {
                if (node instanceof Element) scanner.enqueue(node)
            }
            for (const node of record.addedNodes) {
                if (node instanceof Element) scanner.enqueue(node)
            }
        }
        if (pendingProgramSet.size > 0 || scanner.hasPending()) idleLoop.schedule()
    })
    const root = document.body ?? document.documentElement
    observer.observe(root, {subtree: true, childList: true, characterData: true})
    for (const content of document.querySelectorAll<HTMLElement>(CHAT_FLOW_SELECTOR)) scanner.enqueue(content)
    if (scanner.hasPending()) idleLoop.schedule()

    return () => {
        observer.disconnect()
        idleLoop.dispose()
        pendingProgramSet.clear()
        pendingProgramStack.length = 0
        scanner.clear()
        for (const program of [...observedProgramSet]) releaseProgram(program)
        observedProgramSet.clear()
    }
}

// 空闲片段只处理少量绘制，并限制单次 DOM 扫描时长
const MAX_PROGRAM_CANDIDATES_PER_SLICE = 96
const MAX_PROGRAMS_PER_SLICE = 4
const MAX_SCAN_STEPS_PER_SLICE = 96
const MAX_IDLE_SLICE_MS = 4
const MIN_IDLE_REMAINING_MS = 1
const IDLE_CALLBACK_TIMEOUT_MS = 200

// 第一段形状为 ×N 的文本就是数量；装饰副本在 inert 里，接管层里的数字也要跳过，
// 否则第二次扫描会把数字轮自己画出来的 ×N 当成源文本，再挂一层
function findCountReading(program: HTMLElement): HTMLElement | null {
    const row = program.querySelector(DISCLOSURE_ROW_SELECTOR)
    if (row === null) return null
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement
        if (parent === null || parent.closest("[inert]") !== null) continue
        if (parent.closest("." + REEL_HOST_CLASS) !== null) continue
        const text = node.nodeValue?.trim() ?? ""
        if (!PROGRAM_COUNT_PATTERN.test(text)) continue
        return parent
    }
    return null
}
