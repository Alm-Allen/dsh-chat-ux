/**
 * run_code 程序行头部的 ×N：认出数量，把原文本让开，在同一位置挂上 DigitReel
 *
 * 数量不是座位，也没有独立属性；只认 disclosure row 里第一段形状为 ×N 的文本。
 * 观察器只排一帧，数量变化时更新同一棵 React 树，不重建，也不从 0 重播
 */
import {DISCLOSURE_ROW_SELECTOR, PROGRAM_CALL_SELECTOR} from "../../dom-contract"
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
    let flushFrame = 0

    const releaseProgram = (program: HTMLElement): void => {
        const reading = readingByProgramMap.get(program)
        const host = hostByProgramMap.get(program)
        readingByProgramMap.delete(program)
        hostByProgramMap.delete(program)
        observedProgramSet.delete(program)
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

    const flush = (): void => {
        flushFrame = 0
        const programList = [...pendingProgramSet]
        pendingProgramSet.clear()
        for (const program of programList) paintProgram(program)
    }

    const schedule = (program: HTMLElement): void => {
        if (!program.isConnected) return
        pendingProgramSet.add(program)
        if (flushFrame !== 0) return
        flushFrame = window.requestAnimationFrame(flush)
    }

    const observer = new MutationObserver((records) => {
        for (const record of records) {
            // 标题宽度、数量宽度、描述变化都可能改变数量的 offsetLeft；统一排一帧再量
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
                if (!(node instanceof Element)) continue
                const removedProgramList = node.matches(PROGRAM_CALL_SELECTOR)
                    ? [node as HTMLElement]
                    : [...node.querySelectorAll<HTMLElement>(PROGRAM_CALL_SELECTOR)]
                for (const removedProgram of removedProgramList) releaseProgram(removedProgram)
            }
            for (const node of record.addedNodes) {
                if (!(node instanceof Element)) continue
                if (node.matches(PROGRAM_CALL_SELECTOR)) schedule(node as HTMLElement)
                for (const addedProgram of node.querySelectorAll<HTMLElement>(PROGRAM_CALL_SELECTOR)) schedule(addedProgram)
            }
        }
    })
    observer.observe(document.body ?? document.documentElement, {subtree: true, childList: true, characterData: true})
    for (const program of document.querySelectorAll<HTMLElement>(PROGRAM_CALL_SELECTOR)) schedule(program)

    return () => {
        observer.disconnect()
        if (flushFrame !== 0) window.cancelAnimationFrame(flushFrame)
        flushFrame = 0
        pendingProgramSet.clear()
        for (const program of [...observedProgramSet]) releaseProgram(program)
        observedProgramSet.clear()
    }
}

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
