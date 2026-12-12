import assert from "node:assert/strict"
import test from "node:test"
import {createMotionScheduler} from "../src/client/chat/motion/scheduler.ts"
import {appendCharacters} from "../src/client/chat/token/token-segments.ts"
import {exceedsFadeSpeed} from "../src/client/chat/token/token-speed.ts"

test("淡入只在会话解码速度严格超过 170 tok/s 时暂停", () => {
    assert.equal(exceedsFadeSpeed(undefined), false)
    assert.equal(exceedsFadeSpeed({decodeTokens: 500, decodeMs: 0}), false)
    assert.equal(exceedsFadeSpeed({decodeTokens: 340, decodeMs: 2000}), false)
    assert.equal(exceedsFadeSpeed({decodeTokens: 341, decodeMs: 2000}), true)
    assert.equal(exceedsFadeSpeed({decodeTokens: 500, decodeMs: 2000}), true)
    assert.equal(exceedsFadeSpeed({decodeTokens: 500, decodeMs: 3200}), false)
})

function setup(t) {
    const frameCallbackMap = new Map()
    let sequence = 0
    globalThis.requestAnimationFrame = callback => {
        frameCallbackMap.set(++sequence, callback)
        return sequence
    }
    globalThis.cancelAnimationFrame = id => frameCallbackMap.delete(id)
    t.after(() => {
        delete globalThis.requestAnimationFrame
        delete globalThis.cancelAnimationFrame
    })
    const advance = time => {
        assert.equal(frameCallbackMap.size, 1)
        const [[id, callback]] = frameCallbackMap
        frameCallbackMap.delete(id)
        callback(time)
    }
    return {scheduler: createMotionScheduler(), frameCallbackMap, advance}
}

test("共享队列按阶段与优先级执行，同帧去重，续播留到下一帧", t => {
    const {scheduler, frameCallbackMap, advance} = setup(t)
    const animation = scheduler.createScope("fade", "decoration")
    const gesture = scheduler.createScope("input", "interaction")
    const executionOrderList = []
    const paint = frame => {
        executionOrderList.push(frame.busy ? "busy" : "normal")
        if (frame.time === 10) animation.schedule(paint)
    }
    animation.schedule(paint)
    animation.schedule(paint)
    gesture.schedule(() => executionOrderList.push("input"))
    animation.schedule(() => executionOrderList.push("measure"), "measure")
    gesture.schedule(() => executionOrderList.push("update"), "update")
    advance(10)
    assert.deepEqual(executionOrderList, ["measure", "update", "input", "busy"])
    advance(20)
    assert.equal(executionOrderList.at(-1), "normal")
    assert.equal(frameCallbackMap.size, 0)
})

test("卸载能取消同帧尚未执行的任务，也能取消最后一个浏览器帧", t => {
    const {scheduler, frameCallbackMap, advance} = setup(t)
    const first = scheduler.createScope("input", "interaction")
    const last = scheduler.createScope("fade", "decoration")
    let calls = 0
    last.schedule(() => calls++)
    first.schedule(last.dispose)
    advance(10)
    assert.equal(calls, 0)
    last.schedule(() => calls++)
    first.schedule(() => calls++)
    first.dispose()
    assert.equal(frameCallbackMap.size, 0)
})

test("孤立长帧不降级，连续长帧后暂时让路，再恢复", t => {
    const {scheduler, advance} = setup(t)
    const animation = scheduler.createScope("fade", "decoration")
    const overloadResultList = []
    const frameTimeList = [0, 60, 70, 120, 170, 220, 230, 740]
    const tick = frame => {
        overloadResultList.push(frame.overloaded)
        if (overloadResultList.length < frameTimeList.length) animation.schedule(tick)
    }
    animation.schedule(tick)
    for (const time of frameTimeList) advance(time)
    assert.deepEqual(overloadResultList, [false, false, false, false, false, true, true, false])
})

test("逐字错开保留组合字符边界，跨批次衔接，不同回复独立计时", () => {
    const activeCharacterList = []
    const stream = {}
    const segmenter = new Intl.Segmenter(undefined, {granularity: "grapheme"})
    const node = {data: "旧文👨‍👧é新"}
    appendCharacters(activeCharacterList, stream, node, 2, 0, segmenter)
    assert.deepEqual(activeCharacterList.map(c => [node.data.slice(c.start, c.end), c.born]), [["👨‍👧", 0], ["é", 8], ["新", 16]])
    appendCharacters(activeCharacterList, stream, {data: "接着"}, 0, 2, segmenter)
    assert.deepEqual(activeCharacterList.slice(3).map(c => c.born), [24, 32])
    appendCharacters(activeCharacterList, {}, {data: "另一条"}, 0, 2, segmenter)
    assert.equal(activeCharacterList[5].born, 2)
    appendCharacters(activeCharacterList, stream, {data: "停顿后"}, 0, 200, segmenter)
    assert.equal(activeCharacterList.at(-3).born, 200)
})

for (const rate of [250, 500]) {
    test(`每秒 ${rate} 个可见字符持续到达时保持顺序，错峰最多 112 ms，不回退已开始的字符`, () => {
        const activeCharacterList = []
        const stream = {}
        const segmenter = new Intl.Segmenter(undefined, {granularity: "grapheme"})
        for (let now = 0; now < 2000; now += 20) {
            const previousBornList = activeCharacterList.filter(c => c.born <= now).map(c => c.born)
            appendCharacters(activeCharacterList, stream, {data: "字".repeat(rate / 50)}, 0, now, segmenter)
            assert.deepEqual(activeCharacterList.slice(0, previousBornList.length).map(c => c.born), previousBornList)
            assert.ok(activeCharacterList.every((c, i) => !i || activeCharacterList[i - 1].born < c.born))
            assert.ok(activeCharacterList.at(-1).born <= now + 112.0001)
            assert.ok(activeCharacterList.at(-1).born >= now)
            while (activeCharacterList[0]?.born <= now - 168) activeCharacterList.shift()
        }
        const activeCount = activeCharacterList.length
        appendCharacters(activeCharacterList, stream, {data: "字".repeat(600)}, 0, 2000, segmenter)
        assert.equal(activeCharacterList.length, activeCount)
    })
}
