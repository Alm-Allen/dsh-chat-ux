import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"
import {createMotionScheduler, motion} from "../src/client/chat/motion/scheduler.ts"

const {createIdleLoop} = await import("../src/client/chat/motion/idle-work.ts")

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

test("首发只跑交互帧，布局与装饰等落地后各执行一次，等待期间不空转", t => {
    const {scheduler, frameCallbackMap, advance} = setup(t)
    const layout = scheduler.createScope("follow", "layout")
    const decoration = scheduler.createScope("compact", "decoration")
    const calls = []
    const paint = () => calls.push("paint")
    layout.schedule(() => calls.push("layout"))
    const resume = scheduler.pauseBackground()
    decoration.schedule(paint)
    const flight = scheduler.createScope("flight", "interaction")
    flight.schedule(() => calls.push("fly"))
    advance(16)
    assert.deepEqual(calls, ["fly"])
    assert.equal(frameCallbackMap.size, 0)
    decoration.schedule(paint)
    const resumeNext = scheduler.pauseBackground()
    resume()
    resume()
    assert.equal(frameCallbackMap.size, 0)
    const removed = scheduler.createScope("old", "layout")
    removed.schedule(() => calls.push("removed"))
    removed.dispose()
    resumeNext()
    advance(450)
    assert.deepEqual(calls, ["fly", "layout", "paint"])
    assert.equal(frameCallbackMap.size, 0)
})

test("首发暂停已申请的空闲扫描，落地后重取空闲时间，卸载的扫描不会复活", t => {
    const {frameCallbackMap, advance} = setup(t)
    const callbacks = []
    globalThis.window = {requestIdleCallback: run => callbacks.push(run)}
    t.after(() => delete globalThis.window)
    let slices = 0
    const loop = createIdleLoop(() => { slices++; return false }, 50)
    loop.schedule()
    const resume = motion.pauseBackground()
    callbacks.shift()({didTimeout: true})
    loop.schedule()
    assert.equal(slices, 0)
    assert.equal(callbacks.length, 0)
    assert.equal(frameCallbackMap.size, 0)
    resume()
    advance(450)
    assert.equal(callbacks.length, 1)
    callbacks.shift()({didTimeout: false})
    assert.equal(slices, 1)
    const resumeNext = motion.pauseBackground()
    loop.schedule()
    loop.dispose()
    resumeNext()
    assert.equal(frameCallbackMap.size, 0)
    assert.equal(callbacks.length, 0)
})

test("续聊起飞只延后装饰，保留交互、布局、去重和取消", t => {
    const {scheduler, frameCallbackMap, advance} = setup(t)
    const decoration = scheduler.createScope("count", "decoration")
    const cancelled = scheduler.createScope("pie", "decoration")
    const calls = []
    const paint = () => calls.push("paint")
    const start = performance.now()
    scheduler.deferDecorations(80)
    assert.equal(frameCallbackMap.size, 0)
    decoration.schedule(paint)
    cancelled.schedule(() => calls.push("cancelled"))
    scheduler.createScope("flight", "interaction").schedule(() => calls.push("flight"))
    scheduler.createScope("follow", "layout").schedule(() => calls.push("follow"))
    advance(start + 16)
    decoration.schedule(paint)
    cancelled.dispose()
    advance(start + 64)
    assert.deepEqual(calls, ["flight", "follow"])
    advance(performance.now() + 81)
    assert.deepEqual(calls, ["flight", "follow", "paint"])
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
