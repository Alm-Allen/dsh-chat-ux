import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"

const {installProgramFold} = await import("../src/client/chat/fold/program-fold.ts")
const {COMPACT_MODE_EVENT, COMPACT_SELECTOR} = await import("../src/client/chat/compact/compact-styles.ts")

test("简洁档不自动开合程序，切档取消排队且不补收历史，标准档恢复", t => {
    t.mock.timers.enable({apis: ["setTimeout"]})
    let compact = true
    let phase = "running"
    let expanded = false
    let clicks = 0
    const control = Object.assign(new EventTarget(), {
        getAttribute: key => key === "aria-expanded" ? String(expanded) : null,
        click() { clicks++; expanded = !expanded },
    })
    const program = {
        isConnected: true,
        getAttribute: key => key === "data-state" ? phase : null,
        querySelector: () => control,
    }
    const events = Object.assign(new EventTarget(), {
        documentElement: {closest: selector => compact && selector === COMPACT_SELECTOR ? {} : null},
        querySelectorAll: () => [program],
    })
    globalThis.document = events
    globalThis.window = globalThis
    globalThis.HTMLElement = EventTarget
    t.after(() => {
        delete globalThis.document
        delete globalThis.window
        delete globalThis.HTMLElement
    })
    const fold = installProgramFold()
    function mode(next) {
        compact = next
        events.dispatchEvent(new Event(COMPACT_MODE_EVENT))
    }
    fold.sync([program])
    t.mock.timers.tick(50)
    assert.equal(clicks, 0)
    mode(false)
    mode(true)
    t.mock.timers.tick(50)
    assert.equal(clicks, 0, "入队未执行的自动展开应取消")
    expanded = true
    phase = "ok"
    fold.sync([program])
    mode(false)
    t.mock.timers.tick(50)
    assert.equal(clicks, 0, "简洁档手动展开的程序不应在完成或切档后被补收")
    phase = "running"
    expanded = false
    fold.sync([program])
    t.mock.timers.tick(0)
    assert.equal(expanded, true)
    phase = "ok"
    fold.sync([program])
    t.mock.timers.tick(20)
    assert.equal(expanded, false)
    assert.equal(clicks, 2)
    fold.dispose()
    mode(false)
    t.mock.timers.tick(50)
    assert.equal(clicks, 2)
})
