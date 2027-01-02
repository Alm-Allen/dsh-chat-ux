import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"
const {createActivityPlayback} = await import("../src/client/chat/compact/activity-playback.ts")
import {followStep} from "../src/client/chat/follow/follow-step.ts"

const tool = id => ({kind: "tool", icon: "read", text: `${id}.ts`, lineKey: `file:${id}`, onlyThinking: false})
const thought = text => ({kind: "thinking", text, lineKey: "step:2", onlyThinking: true})
const idle = {kind: "idle", text: "", lineKey: "idle", onlyThinking: false}

test("稀疏调用逐项停留，思考只追最新快照，新工具直接取代过期思考", () => {
    const player = createActivityPlayback(true)
    player.push(tool(2), [tool(1), tool(2)], 0)
    assert.equal(player.next(0).frame.text, "1.ts")
    player.push(thought("稍早的想法"), [], 25)
    assert.equal(player.next(100).wait, 100)
    assert.equal(player.next(200).frame.text, "2.ts")
    const latest = thought("分析结果".repeat(20))
    player.push(latest, [], 300)
    assert.equal(player.next(399).frame, undefined)
    assert.ok(latest.text.startsWith(player.next(400).frame.text))
    assert.equal(player.next(550).frame, latest)
    player.push(idle, [tool(3), tool(4)], 600)
    assert.equal(player.next(600).frame.text, "3.ts")
    player.push(thought("不必播出"), [], 610)
    player.push(tool(5), [tool(5)], 620)
    assert.equal(player.next(800).frame.text, "4.ts")
    assert.equal(player.next(1000).frame.text, "5.ts")
})

test("百次并发按帧取样，保留头尾并在一秒左右追上实时状态", () => {
    for (const hz of [30, 60, 120]) {
        const player = createActivityPlayback(true)
        const burst = Array.from({length: 100}, (_, i) => tool(i))
        player.push(idle, burst, 0)
        const result = []
        for (let frame = 0; frame < hz * 2; frame++) {
            const now = frame * 1000 / hz
            const step = player.next(now)
            if (step.frame?.kind === "tool") result.push({id: parseInt(step.frame.text), now})
        }
        assert.equal(result[0].id, 0)
        assert.equal(result.at(-1).id, 99)
        assert.ok(result.length >= 10 && result.length < 30)
        assert.ok(result.at(-1).now < 1000)
        for (let i = 1; i < result.length; i++) assert.ok(result[i].id > result[i - 1].id)
    }
})

test("长帧、后台恢复、减弱动态及提问不会补播陈旧队列", () => {
    const player = createActivityPlayback(true)
    player.push(idle, [tool(1), tool(2), tool(3)], 0)
    assert.equal(player.next(1500).frame.text, "3.ts")
    const ask = {...tool(4), icon: "questions"}
    player.push(ask, [tool(2), ask], 1501)
    assert.equal(player.next(1501).frame, ask)
    const current = thought("恢复标签页时应当直接显示的最新一行")
    player.push(current, [tool(5)], 1600)
    assert.equal(player.next(1600, true).frame, current)
    assert.equal(player.next(1800, true).frame, undefined)
})

test("中英文空闲提示各 50 条，每十秒换一句，不重复、不抢占新内容", () => {
    for (const chinese of [true, false]) {
        const player = createActivityPlayback(chinese)
        player.push(idle, [], 0)
        const texts = new Set()
        let previous
        assert.deepEqual(player.next(0), {wait: 5000})
        player.push(idle, [], 3000)
        assert.deepEqual(player.next(4999), {wait: 1})
        let now = 0
        for (let i = 0; i <= 50; i++) {
            now = 5000 + i * 10000
            const {frame, wait} = player.next(now)
            assert.equal(wait, 10000)
            assert.equal(frame.kind, "idle")
            assert.equal(/\p{Script=Han}/u.test(frame.text), chinese)
            assert.notEqual(frame.lineKey, previous)
            previous = frame.lineKey
            if (i < 50) texts.add(frame.text)
            else assert.ok(texts.has(frame.text))
            player.push(idle, [], now + 200)
            assert.deepEqual(player.next(now + 9999), {wait: 1})
        }
        assert.equal(texts.size, 50)
        player.push(thought("好"), [], now + 9999)
        assert.equal(player.next(now + 9999).frame.text, "好")
        player.push(idle, [], now + 10000)
        assert.deepEqual(player.next(now + 30000), {})
    }
})

test("首句之前的思考、工具和同批完成的调用都取消占位，后续空帧保留最后的真实内容", () => {
    for (const [frame, batch] of [[thought("新"), []], [tool(1), []], [idle, [tool(1)]]]) {
        const player = createActivityPlayback(true)
        player.push(idle, [], 0)
        assert.deepEqual(player.next(2500), {wait: 2500})
        player.push(frame, batch, 4999)
        assert.equal(player.next(4999).frame, batch.at(-1) ?? frame)
        player.push(idle, [], 5000)
        assert.deepEqual(player.next(5300), {})
        assert.deepEqual(player.next(20000), {})
    }
})

test("工具结束保留说明但撤下读数，同批完成和后台恢复也不留旧行数", () => {
    const script = {...tool(1), tool: "run_code", added: 17}
    const player = createActivityPlayback(true)
    player.push(script, [], 0)
    assert.equal(player.next(0).frame.added, 17)
    player.push(idle, [], 200)
    const held = player.next(200).frame
    assert.equal(held.text, script.text)
    assert.equal(held.added, undefined)
    for (const resume of [true, false]) {
        const last = {...tool(2), kind: "file", added: 8, removed: 4}
        player.push(idle, [last], 300)
        if (!resume) assert.equal(player.next(300).frame, last)
        const end = player.next(550, resume).frame
        assert.equal(end.text, last.text)
        assert.deepEqual([end.added, end.removed], [undefined, undefined])
        assert.deepEqual(player.next(6000), {})
    }
})

test("持续每帧追加数个字符时沿用播放时间，尾窗回收也不重新起跑", () => {
    for (const size of [4, 10, 24]) {
        const player = createActivityPlayback(true)
        let text = ""
        let latest
        for (let i = 0; i < 100; i++) {
            text += String(i).padStart(size, "字")
            latest = thought(text.length > 160 ? "…" + text.slice(-159) : text)
            player.push(latest, [], i * 16)
            const shown = player.next(i * 16).frame
            assert.ok(latest.text.startsWith(shown.text))
            if (i >= 10) assert.ok(latest.text.length - shown.text.length <= size * 4)
        }
        assert.equal(player.next(1700).frame, latest)
    }
})

test("平滑释放大块思考文本，不拆组合字符，单字响应无需等待", () => {
    const player = createActivityPlayback(true)
    const frame = thought("👩‍💻" + "这是一次分块推送的思考内容".repeat(3))
    player.push(frame, [], 0)
    assert.equal(player.next(0).frame.text, "👩‍💻")
    const middle = player.next(80).frame.text
    assert.ok(middle.length < frame.text.length && frame.text.startsWith(middle))
    assert.equal(player.next(180).frame, frame)
    const next = thought(frame.text + "！")
    player.push(next, [], 200)
    assert.equal(player.next(200).frame, next)
    const position = followStep({top: 0, velocity: 0}, 1000, 16, Infinity)
    assert.ok(position.top > 0 && position.top < 100)
})
