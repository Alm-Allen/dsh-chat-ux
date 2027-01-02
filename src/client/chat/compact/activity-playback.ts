import type {ActivityFrame} from "./activity"
import {appendedTail} from "./motion-text"

/** 子调用按派发顺序播放；思考只保留最新目标，不把每次快照排成一条历史。 */
export function createActivityPlayback(chinese: boolean) {
    const calls: {frame: ActivityFrame; at: number}[] = []
    const idleTexts: string[] = []
    let lastHint = ""
    let idleAt = 0
    let target: ActivityFrame | undefined
    let shown: ActivityFrame | undefined
    let lastCallAt = -Infinity
    let lastInterval = 0
    let lastThinkingAt = -Infinity
    let cadence = 160
    let lastRevealAt = 0
    let reveal: {frame: ActivityFrame; units: string[]; start: number; duration: number} | undefined
    let catchUp = false
    let segmenter: Intl.Segmenter | undefined

    const push = (frame: ActivityFrame, batch: ActivityFrame[], now: number): void => {
        if (frame.icon === "questions") {
            calls.length = 0
            lastInterval = 0
        } else {
            for (const item of batch) {
                if (item.failed) {
                    calls.length = 0
                    lastInterval = 0
                }
                calls.push({frame: item, at: now})
            }
            if (calls.length > MAX_QUEUE) calls.splice(0, calls.length - MAX_QUEUE)
        }
        if (!frame.text) {
            // 完成后只保留最后一条说明。队列里的调用仍按原始读数播放，不能改写原帧。
            const last = batch.at(-1) ?? target
            if (!last) {
                idleAt = now + IDLE_FIRST_MS
                target = {kind: "idle", text: "", lineKey: "idle", onlyThinking: false}
            } else {
                target = last.added === undefined && last.removed === undefined
                    ? last : {...last, added: undefined, removed: undefined}
            }
            return
        }
        if (frame.kind === "thinking") {
            const gap = now - lastThinkingAt
            if (gap > 0 && gap < 1000 && target?.lineKey === frame.lineKey) {
                cadence = Math.min(320, Math.max(50, 0.4 * cadence + 0.6 * gap))
            }
            lastThinkingAt = now
            if (calls.length || now < lastCallAt + lastInterval) catchUp = true
        } else {
            catchUp = false
            reveal = undefined
        }
        target = frame
    }

    const next = (now: number, reduced = false): PlaybackStep => {
        if (!target) return {}
        if (reduced) {
            calls.length = 0
            lastInterval = 0
            reveal = undefined
            catchUp = false
        }
        const oldest = calls[0]
        if (oldest) {
            // 积压越多，切换越快。超过可绘制的帧数时等距取样，始终保留最后一个调用。
            const budget = Math.max(0, oldest.at + MAX_LAG_MS - now)
            const count = calls.length
            const interval = Math.max(MIN_INTERVAL_MS, Math.min(200, 720 / count, budget / count))
            const wait = lastCallAt + Math.min(lastInterval, interval) - now
            if (wait > 0) return {wait}
            const slots = Math.max(1, Math.floor(budget / MIN_INTERVAL_MS))
            const stride = Math.max(1, Math.floor(count / slots))
            const chosen = slots === 1 ? calls[count - 1] ?? oldest : oldest
            calls.splice(0, stride)
            lastCallAt = now
            lastInterval = interval
            reveal = undefined
            shown = chosen.frame
            return {frame: shown, interval, wait: interval}
        }
        if (target.lineKey !== shown?.lineKey && now < lastCallAt + lastInterval) {
            return {wait: lastCallAt + lastInterval - now}
        }
        if (target.kind === "idle") {
            if (now < idleAt) return {wait: idleAt - now}
            // 真正显示时才抽取，短暂空窗不消耗文案；新一轮首句也不重复上一句。
            if (!idleTexts.length) {
                for (const [zh, en] of IDLE_TEXTS) idleTexts.push(chinese ? zh : en)
            }
            let index = Math.floor(Math.random() * idleTexts.length)
            if (idleTexts[index] === lastHint) index = (index + 1) % idleTexts.length
            const [text] = idleTexts.splice(index, 1)
            lastHint = text ?? ""
            shown = {...target, text: lastHint, lineKey: "idle:" + lastHint}
            idleAt = now + IDLE_ROTATE_MS
            return {frame: shown, wait: IDLE_ROTATE_MS}
        }
        if (target === shown) return {}
        if (target.kind !== "thinking" || reduced) {
            shown = target
            return {frame: target}
        }

        if (reveal?.frame !== target) {
            const sameLine = shown?.lineKey === target.lineKey
            const suffix = sameLine && shown ? appendedTail(shown.text, target.text) : target.text
            if (suffix === undefined || suffix.length <= 2) {
                shown = target
                reveal = undefined
                catchUp = false
                return {frame: target}
            }
            segmenter ??= new Intl.Segmenter(undefined, {granularity: "grapheme"})
            const units = Array.from(segmenter.segment(suffix), part => part.segment)
            // 连续分块时沿用上帧以来的时间，不能让每次快照都只放出第一个字。
            const elapsed = sameLine && reveal ? Math.min(64, now - lastRevealAt) : 0
            const duration = Math.min(catchUp ? 150 : cadence, units.length * 16)
            reveal = {frame: target, units, start: now - elapsed, duration}
            catchUp = false
        }
        lastRevealAt = now
        const {units, start, duration} = reveal
        const visible = Math.max(1, Math.ceil(units.length * (now - start) / duration))
        if (visible >= units.length) {
            shown = target
            reveal = undefined
            return {frame: target}
        }
        const text = target.text.slice(0, -units.slice(visible).join("").length)
        shown = {...target, text}
        return {frame: shown, wait: 0}
    }

    return {push, next}
}

interface PlaybackStep {
    frame?: ActivityFrame
    /** 快速滚动时，一次上下换行占满整个间隔。 */
    interval?: number
    wait?: number
}

const MAX_QUEUE = 256
const MAX_LAG_MS = 900
const MIN_INTERVAL_MS = 42
const IDLE_FIRST_MS = 5000
const IDLE_ROTATE_MS = 10000

const IDLE_TEXTS = [
    ["我正在处理哦，请稍等…", "Working on it, just a moment…"],
    ["再给我一点点时间…", "Give me a little more time…"],
    ["让我理一理思路…", "Let me think this through…"],
    ["容我琢磨一下…", "Let me mull that over…"],
    ["咦，换个角度呢？", "Hmm, what if we tried another angle?"],
    ["让我把线索串起来…", "Connecting the dots…"],
    ["马上了，马上了…", "Almost there, almost there…"],
    ["再找找线索…", "On the lookout for more clues…"],
    ["等一下，我捋捋…", "Hang on, let me untangle this…"],
    ["线头藏哪儿了？", "Where’s the end of this thread?"],
    ["小鲸鱼潜水中…", "The little whale is diving…"],
    ["咕噜咕噜，思绪冒泡中…", "Thoughts are bubbling up…"],
    ["往深处再游一点…", "Swimming a little deeper…"],
    ["小鲸鱼探出头来换口气…", "A little whale coming up for air…"],
    ["思绪在水面下打了个转…", "Thoughts are swirling below the surface…"],
    ["小鲸鱼还在这儿哦…", "Still here, fins and all…"],
    ["尾巴一摆，继续想…", "A flick of the tail, and back to thinking…"],
    ["正在深度求索…", "Deep in thought, deep in the sea…"],
    ["脑海里泛起了涟漪…", "A few ripples of thought…"],
    ["咕嘟，冒个泡…", "Just popping up for a breath…"],
    ["我想把这件事说清楚…", "Finding a clear way to put it…"],
    ["这个词，还是那个词？", "This word or that one?"],
    ["怎么讲才不绕口呢？", "How can I say that without a tongue twister?"],
    ["我在脑海里打个草稿…", "Sketching out a thought…"],
    ["换个说法，重来一遍…", "Let me try that another way…"],
    ["先抓大鱼，再捞小虾…", "Big fish first, then the shrimp…"],
    ["让我组织一下语言…", "Putting it into words…"],
    ["等我把这句话揉圆了…", "Smoothing out this sentence…"],
    ["给思绪排个队…", "Lining up my thoughts…"],
    ["拼图还差哪一块呢？", "Which puzzle piece am I missing?"],
    ["先不急着下结论…", "Taking a moment before drawing conclusions…"],
    ["再往下潜一米…", "Just one more metre down…"],
    ["嗯？好像有点意思…", "Hmm, now that’s interesting…"],
    ["从头到尾过一遍…", "Thinking it through from start to finish…"],
    ["我的放大镜呢？", "Where’s my magnifying glass?"],
    ["让我想想有没有遗漏…", "Thinking about what I might have missed…"],
    ["一口吃不下，分几口…", "One bite at a time…"],
    ["退后一步看看全貌…", "Stepping back for a wider view…"],
    ["小线索，别跑…", "Come back here, little clue…"],
    ["掉个头，再游一圈…", "Turning around for another lap…"],
    ["思路正在慢慢成形…", "An idea is taking shape…"],
    ["灵感灵感，收到请回答…", "Calling inspiration, do you copy?"],
    ["脑内小齿轮转动中…", "Little gears are turning…"],
    ["给想法一点发芽的时间…", "Giving an idea time to sprout…"],
    ["把散落的想法拢一拢…", "Gathering a few loose thoughts…"],
    ["一个一个来，想法们别挤…", "One at a time, ideas. No pushing…"],
    ["让这个想法再酝酿一下…", "Letting that idea simmer…"],
    ["我还在呢，稍等一下哦…", "Still here, just a moment…"],
    ["嘘，听听脑海里的回声…", "Shh, listening for an echo…"],
    ["谢谢你等我慢慢想…", "Thanks for giving me time to think…"],
] as const
