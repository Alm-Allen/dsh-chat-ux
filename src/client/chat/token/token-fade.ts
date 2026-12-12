import {motion} from "../motion/scheduler"
import type {MotionFrame} from "../motion/scheduler"
import {appendCharacters} from "./token-segments"
import type {Character} from "./token-segments"
import {observeTokenText} from "./token-observer"

/** React 保持原文和节点所有权，动画只改变最近新增区间的颜色 */
export function installTokenFade(): () => void {
    if (typeof Highlight === "undefined" || typeof StaticRange === "undefined"
        || !CSS.highlights || typeof Intl.Segmenter === "undefined") return () => {}
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
    let stopFade: (() => void) | null = null
    const syncVisibility = (): void => {
        stopFade?.()
        stopFade = document.hidden || reducedMotion.matches ? null : startFade()
    }
    syncVisibility()
    document.addEventListener("visibilitychange", syncVisibility)
    reducedMotion.addEventListener("change", syncVisibility)
    return () => {
        document.removeEventListener("visibilitychange", syncVisibility)
        reducedMotion.removeEventListener("change", syncVisibility)
        stopFade?.()
    }
}

// 每个字从最淡到最终颜色的时长，以及分档数
const FADE_DURATION_MS = 168
const FADE_STEP_COUNT = 24
// 每个档位读这个变量，调用方负责把它设成所在元素的正文色
const TOKEN_COLOR_VARIABLE = "--chat-ux-token-color"
const highlightNameList = Array.from({length: FADE_STEP_COUNT}, (_, index) => "chat-ux-token-" + index)
const highlightStyleList = highlightNameList.map((name, index) =>
    "[data-streaming] ::highlight(" + name + ") {color: color-mix(in srgb, var("
    + TOKEN_COLOR_VARIABLE + ", currentColor) " + (20 + 80 * index / FADE_STEP_COUNT) + "%, transparent)}"
).join("\n")

function startFade(): () => void {
    const motionScope = motion.createScope("token-fade", "decoration")
    const segmenter = new Intl.Segmenter(undefined, {granularity: "grapheme"})
    const styleSheet = document.createElement("style")
    styleSheet.textContent = highlightStyleList
    document.head.append(styleSheet)
    const coloredParentSet = new Set<HTMLElement>()
    const paintedHighlightNameSet = new Set<string>()
    let activeCharacterList: Character[] = []

    const paint = ({time, busy, overloaded}: MotionFrame): void => {
        const usedParentSet = new Set<HTMLElement>()
        const rangeByHighlightNameMap = new Map<string, StaticRange[]>()
        let pendingRange: {range: StaticRangeInit, rangeBucketList: StaticRange[]} | null = null
        if (overloaded) activeCharacterList = []
        let keptCharacterCount = 0
        for (let i = 0; i < activeCharacterList.length; i++) {
            const character = activeCharacterList[i]
            if (character === undefined || time >= character.born + FADE_DURATION_MS) continue
            const {node, start} = character
            const parent = node.parentElement
            if (!parent?.isConnected || node.length < character.end) continue
            if (!usedParentSet.has(parent)) {
                if (parent.closest("div[data-streaming]") === null) continue
                if (parent.closest('[data-variant="think"]:not([data-state="running"])') !== null) continue
                usedParentSet.add(parent)
            }
            activeCharacterList[keptCharacterCount++] = character
            let step = Math.max(0, Math.floor((time - character.born) * FADE_STEP_COUNT / FADE_DURATION_MS))
            if (busy) step -= step % 2
            // 繁忙时按两档合并，同一个字只能越来越亮
            character.step = Math.max(character.step, step)
            const highlightName = highlightNameList[character.step]
            if (highlightName === undefined) continue
            let rangeBucketList = rangeByHighlightNameMap.get(highlightName)
            if (rangeBucketList === undefined) {
                rangeBucketList = []
                rangeByHighlightNameMap.set(highlightName, rangeBucketList)
            }
            // 同节点相邻的同色字符只构造一次 StaticRange
            if (pendingRange !== null && pendingRange.rangeBucketList === rangeBucketList && pendingRange.range.endContainer === node && pendingRange.range.endOffset === start) {
                pendingRange.range.endOffset = character.end
                continue
            }
            if (pendingRange !== null) pendingRange.rangeBucketList.push(new StaticRange(pendingRange.range))
            pendingRange = {rangeBucketList, range: {startContainer: node, startOffset: start, endContainer: node, endOffset: character.end}}
        }
        if (pendingRange !== null) pendingRange.rangeBucketList.push(new StaticRange(pendingRange.range))
        activeCharacterList.length = keptCharacterCount
        for (const parent of coloredParentSet) {
            if (usedParentSet.has(parent)) continue
            parent.style.removeProperty(TOKEN_COLOR_VARIABLE)
            coloredParentSet.delete(parent)
        }
        for (const highlightName of paintedHighlightNameSet) {
            if (rangeByHighlightNameMap.has(highlightName)) continue
            CSS.highlights.delete(highlightName)
            paintedHighlightNameSet.delete(highlightName)
        }
        for (const [highlightName, rangeBucketList] of rangeByHighlightNameMap) {
            CSS.highlights.set(highlightName, new Highlight(...rangeBucketList))
            paintedHighlightNameSet.add(highlightName)
        }
        if (activeCharacterList.length > 0) motionScope.schedule(paint)
    }

    const unwatch = observeTokenText((stream, node, start) => {
        if (motion.overloaded()) return
        const parent = node.parentElement
        const initialHighlightName = highlightNameList[0]
        if (parent === null || initialHighlightName === undefined) return
        const activeCount = activeCharacterList.length
        appendCharacters(activeCharacterList, stream, node, start, performance.now(), segmenter)
        if (activeCharacterList.length === activeCount) return

        // React 可能在本帧的 rAF 中提交文字。新增部分必须在首次绘制前上色，
        // 否则会先以原色显示一帧。后续渐变仍由共享队列推进
        if (!coloredParentSet.has(parent)) {
            const color = getComputedStyle(parent).color
            parent.style.setProperty(TOKEN_COLOR_VARIABLE, color)
            coloredParentSet.add(parent)
        }
        const range = new StaticRange({
            startContainer: node, startOffset: start, endContainer: node, endOffset: node.length,
        })
        const highlight = CSS.highlights.get(initialHighlightName)
        if (highlight === undefined) CSS.highlights.set(initialHighlightName, new Highlight(range))
        else highlight.add(range)
        paintedHighlightNameSet.add(initialHighlightName)
        motionScope.schedule(paint)
    }, node => {
        activeCharacterList = activeCharacterList.filter(character => character.node !== node)
    })

    return () => {
        unwatch()
        motionScope.dispose()
        for (const highlightName of paintedHighlightNameSet) CSS.highlights.delete(highlightName)
        for (const parent of coloredParentSet) parent.style.removeProperty(TOKEN_COLOR_VARIABLE)
        styleSheet.remove()
    }
}
