import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"

const {isSessionSwitch} = await import("../src/client/chat/follow/call-appeared.ts")
const {collapseTurnProcessControls, shouldCollapseTurnProcessControl} = await import("../src/client/chat/fold/turn-process-fold.ts")

test("只有会话 id 从旧值换成新值才算切会话", () => {
    assert.equal(isSessionSwitch(null, "a"), false)
    assert.equal(isSessionSwitch("a", "a"), false)
    assert.equal(isSessionSwitch("a", "b"), true)
    assert.equal(isSessionSwitch("a", null), false)
})

test("切会话只收拢已展开且可收起的整轮控件", () => {
    const expanded = {disabled: false, getAttribute: () => "true", closest: () => null, click() { clicked += 1 }}
    const disabled = {disabled: true, getAttribute: () => "true", closest: () => null, click() { clicked += 1 }}
    const collapsed = {disabled: false, getAttribute: () => "false", closest: () => null, click() { clicked += 1 }}
    let clicked = 0
    assert.equal(shouldCollapseTurnProcessControl(expanded), true)
    assert.equal(shouldCollapseTurnProcessControl(disabled), false)
    assert.equal(shouldCollapseTurnProcessControl(collapsed), false)
    collapseTurnProcessControls([expanded, disabled, collapsed])
    assert.equal(clicked, 1)
})
