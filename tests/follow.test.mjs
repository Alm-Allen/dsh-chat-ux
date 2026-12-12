import assert from "node:assert/strict"
import test from "node:test"
import {followStep} from "../src/client/chat/follow/follow-step.ts"

test("不同刷新率下经过相同时间，位置和速度一致", () => {
    const samples = [60, 120, 160].map(hz => {
        let position = {top: 0, velocity: 0}
        for (let i = 0; i < hz / 10; i++) position = followStep(position, 200, 1000 / hz)
        return position
    })
    assert.ok(samples[0].top > 100 && samples[0].top < 200)
    for (const sample of samples) {
        assert.ok(Math.abs(sample.top - samples[0].top) < 0.001)
        assert.ok(Math.abs(sample.velocity - samples[0].velocity) < 0.001)
    }
})

test("新一行保留上一行的速度，连续输出超过一秒也不突然贴底", () => {
    let position = {top: 0, velocity: 0}
    let target = 0
    for (let frame = 0; frame < 360; frame++) {
        if (frame % 24 === 0) {
            target += 24
            if (frame > 0) {
                assert.ok(position.velocity > 0)
                assert.deepEqual(followStep(position, target, 0), position)
            }
        }
        const next = followStep(position, target, 1000 / 120)
        assert.ok(next.top > position.top && next.top < target)
        assert.ok(next.top - position.top < 2.5)
        position = next
    }
    for (let i = 0; i < 60; i++) position = followStep(position, target, 1000 / 120)
    assert.deepEqual(position, {top: target, velocity: 0})
})

test("工具展开时限制落后距离，突然收起时不越过新目标", () => {
    let position = followStep({top: 0, velocity: 0}, 1000, 16)
    assert.ok(position.top >= 760 && position.top < 1000)
    const target = position.top + 8
    for (let i = 0; i < 60; i++) {
        const next = followStep(position, target, 16)
        assert.ok(next.top >= position.top && next.top <= target)
        position = next
    }
    assert.deepEqual(position, {top: target, velocity: 0})
})
