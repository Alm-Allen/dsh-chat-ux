import assert from "node:assert/strict"
import test from "node:test"
import {createMotionScheduler} from "../src/client/chat/motion/scheduler.ts"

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
