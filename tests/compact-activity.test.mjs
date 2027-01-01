import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"

const {watchActivity, readTurnInfo} = await import("../src/client/chat/compact/activity.ts")
const {readFileIntent} = await import("../src/client/chat/compact/file-intent.ts")

function createSource(initial) {
    const source = {
        value: initial,
        listeners: new Set(),
        getSnapshot() {
            return source.value
        },
        subscribe(listener) {
            source.listeners.add(listener)
            return () => {
                source.listeners.delete(listener)
            }
        },
        set(next) {
            source.value = next
            for (const listener of [...source.listeners]) listener()
        },
    }
    return source
}

function createSlots() {
    const listeners = new Set()
    const slots = {
        entries: [],
        slotsInjectCalls: [],
        entriesOfSlot(name) {
            assert.equal(name, "conversation.chat.flow")
            return slots.entries
        },
        subscribe(name, listener) {
            assert.equal(name, "conversation.chat.flow")
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
        inject(name) {
            slots.slotsInjectCalls.push(name)
            throw new Error("watchActivity 不应调用 slots.inject")
        },
        setEntries(entries, notify = true) {
            slots.entries = entries
            if (notify) for (const listener of [...listeners]) listener()
        },
        listenerCount() {
            return listeners.size
        },
    }
    return slots
}

function connectFlow(slots, {sessionId = "session-a", groupKey = "group:1", groupSource = createSource(undefined), nodeSources = new Map()} = {}) {
    const injectCalls = []
    const groupKeyCalls = []
    const nodeKeyCalls = []
    const entry = {
        options: {},
        inject(id) {
            injectCalls.push(id)
            return {
                keyedHooks: {
                    chatGroup(key) {
                        groupKeyCalls.push(key)
                        return key === groupKey ? groupSource : undefined
                    },
                    chatNode(key) {
                        nodeKeyCalls.push(key)
                        return nodeSources.get(key)
                    },
                },
            }
        },
    }
    slots.entries = [entry]
    return {entry, injectCalls, groupKeyCalls, nodeKeyCalls}
}

function startWatcher(slots, options = {}) {
    const frames = []
    const stop = watchActivity(
        slots,
        options.sessionId ?? "session-a",
        options.groupKey ?? "group:1",
        options.chinese ?? true,
        options.liveDiff ?? (() => true),
        frame => {
            frames.push(frame)
            options.onEmit?.(frame, frames)
        },
        options.countDiff,
    )
    return {frames, stop, latest: () => frames.at(-1)}
}

function groupSnapshot(members, {closed = false, turn = 1} = {}) {
    return {
        key: "group:1",
        members,
        data: {turn, closed, summary: {counts: [], running: undefined, runningDetail: ""}},
    }
}

function reasoningMember(key) {
    return {kind: "node", key, groupPart: "reasoning"}
}

function toolMember(key) {
    return {kind: "node", key}
}

function nodeLocation(start, turn = 1) {
    return {
        kind: "step",
        turn: {turn, status: "open", start: {time: start}, end: undefined},
        step: {turn, step: 1, status: "open"},
    }
}

function reasoningNode(key, text, {status = "running", start = 1000} = {}) {
    return {
        key,
        kind: "assistant-step",
        location: nodeLocation(start),
        data: {status, turn: 1, step: 1, time: start, blocks: [{kind: "reasoning", text}]},
    }
}

function toolNode(key, root, {start = 1000} = {}) {
    return {
        key,
        kind: "tool-call",
        location: nodeLocation(start),
        data: {root},
    }
}

function makeArgs(values, {preparing = true, calls = []} = {}) {
    const state = {values, preparing}
    const args = {
        has(key) {
            return Object.hasOwn(state.values, key)
        },
        text(key) {
            calls.push(["text", key])
            const value = state.values[key]
            return typeof value === "string" ? value : undefined
        },
        textPrefix(key, maxLength) {
            calls.push(["textPrefix", key, maxLength])
            const value = state.values[key]
            return typeof value === "string" ? value.slice(0, maxLength) : undefined
        },
        value(key) {
            return state.values[key]
        },
        closed() {
            return !state.preparing
        },
        complete(key) {
            return !state.preparing && Object.hasOwn(state.values, key)
        },
        isSealed: false,
    }
    return {args, state, calls}
}

function runningRoot(name, args, {callId = "outer", phase = "start", time = 2000, subCalls = []} = {}) {
    return {phase, callId, name, time, args, subCalls}
}

test("等待态只读取本会话本轮的开始时间，不留下额外节点订阅", () => {
    const slots = createSlots()
    const source = createSource({location: nodeLocation(4321)})
    const {injectCalls} = connectFlow(slots, {nodeSources: new Map([["turn:1", source]])})
    assert.equal(readTurnInfo(slots, "session-a", "turn:1", []).startTime, 4321)
    assert.deepEqual(injectCalls, ["session-a"])
    assert.equal(source.listeners.size, 0)
    assert.deepEqual(readTurnInfo(slots, "session-a", "", []), {})
})

test("通过最终步骤号识别正式回复，停止和失败不能被当作正常收起", () => {
    const slots = createSlots()
    const source = createSource(undefined)
    const answer = createSource({data: {step: 4}})
    const draft = createSource({data: {step: 3}})
    connectFlow(slots, {nodeSources: new Map([["turn:1", source], ["answer", answer], ["draft", draft]])})
    for (const kind of ["end", "aborted", "interrupted", "error"]) {
        const turn = {status: "closed", start: {time: 1000}, end: {data: {reason: {kind}}}}
        source.set({location: {turn}, data: {answerStep: 4}})
        assert.deepEqual(readTurnInfo(slots, "session-a", "turn:1", ["answer", "draft"]), {
            startTime: 1000, answerKey: "answer", interrupted: kind !== "end",
        })
        source.set({location: {turn}, data: {answerStep: null}})
        assert.equal(readTurnInfo(slots, "session-a", "turn:1", ["draft"]).answerKey, null)
    }
    assert.equal(answer.listeners.size + draft.listeners.size + source.listeners.size, 0)
})

test("实时思考取最新非空行，剥离 signature，追加不换 key，历史思考不展示", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([reasoningMember("r1")]))
    const reasoningSource = createSource(
        reasoningNode("r1", "<signature>secret</signature>\nfirst line\n  最新一行  ", {start: 1234}),
    )
    const nodeSources = new Map([["r1", reasoningSource]])
    connectFlow(slots, {groupSource, nodeSources})

    const {frames, stop, latest} = startWatcher(slots)
    let frame = latest()
    assert.equal(frame.kind, "thinking")
    assert.equal(frame.text, "最新一行")
    assert.equal(frame.onlyThinking, true)
    assert.equal(frame.startTime, 1234)
    assert.ok(!frame.text.includes("secret"))
    assert.ok(!frame.text.includes("正在思考"))
    const firstKey = frame.lineKey

    reasoningSource.set(reasoningNode("r1", "<signature>secret</signature>\nfirst line\n  最新一行 继续", {start: 1234}))
    frame = latest()
    assert.equal(frame.text, "最新一行 继续")
    assert.equal(frame.lineKey, firstKey)

    reasoningSource.set(reasoningNode("r1", "<signature>secret</signature>\nfirst line\n  最新一行 继续\n第二行", {start: 1234}))
    frame = latest()
    assert.equal(frame.text, "第二行")
    assert.notEqual(frame.lineKey, firstKey)

    reasoningSource.set(reasoningNode("r1", "<signature>尚未完成", {start: 1234}))
    frame = latest()
    assert.equal(frame.kind, "thinking")
    assert.equal(frame.text, "")
    assert.equal(frame.onlyThinking, true)

    reasoningSource.set(reasoningNode("r1", "<sign", {start: 1234}))
    assert.equal(latest().text, "")

    const longLine = "前".repeat(180) + "尾部TAIL"
    reasoningSource.set(reasoningNode("r1", longLine, {start: 1234}))
    frame = latest()
    assert.ok(frame.text.startsWith("…"))
    assert.ok(frame.text.endsWith("尾部TAIL"))
    assert.ok(Array.from(frame.text).length <= 160)
    assert.ok(!frame.text.includes("正在思考"))

    reasoningSource.set(reasoningNode("r1", "已结束的历史思考", {status: "settled", start: 1234}))
    frame = latest()
    assert.equal(frame.kind, "idle")
    assert.equal(frame.text, "")
    assert.equal(frame.onlyThinking, true)

    groupSource.set(groupSnapshot([reasoningMember("r1")], {closed: true}))
    frame = latest()
    assert.equal(frame.kind, "closed")
    assert.equal(frame.text, "")
    assert.equal(frame.onlyThinking, true)
    assert.equal(frame.startTime, 1234)

    stop()
})

test("工具压过思考，真实最新子调用优先，切换调用更换 lineKey", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([reasoningMember("r1"), toolMember("t1")]))
    const nodeSources = new Map()
    nodeSources.set("r1", createSource(reasoningNode("r1", "仍在思考的内容", {start: 1000})))
    const commandArgs = makeArgs({command: "npm test"}, {preparing: false}).args
    const rootArgs = makeArgs({code: "const x = 1", description: "整体说明"}, {preparing: false}).args
    const root = subCalls => runningRoot("run_code", rootArgs, {subCalls})
    const child = (args = commandArgs) => ({phase: "start", callId: "child-1", name: "bash", time: 3000, args, subCalls: []})
    const toolSource = createSource(toolNode("t1", root([child()]), {start: 1000}))
    nodeSources.set("t1", toolSource)
    connectFlow(slots, {groupSource, nodeSources})

    const {latest, stop} = startWatcher(slots)
    let frame = latest()
    assert.equal(frame.kind, "tool")
    assert.equal(frame.text, "正在运行命令 · npm test")
    assert.equal(frame.onlyThinking, false)
    assert.equal(frame.startTime, 1000)
    const firstKey = frame.lineKey

    const updatedArgs = makeArgs({command: "npm test --watch"}, {preparing: false}).args
    toolSource.set(toolNode("t1", root([child(updatedArgs)]), {start: 1000}))
    frame = latest()
    assert.equal(frame.text, "正在运行命令 · npm test --watch")
    assert.equal(frame.lineKey, firstKey)

    const readArgs = makeArgs({file_path: "src/a.ts"}, {preparing: false}).args
    const readChild = {phase: "start", callId: "child-2", name: "read", time: 4000, args: readArgs, subCalls: []}
    toolSource.set(toolNode("t1", root([child(updatedArgs), readChild]), {start: 1000}))
    frame = latest()
    assert.equal(frame.kind, "tool")
    assert.equal(frame.text, "正在读取文件 · src/a.ts")
    assert.notEqual(frame.lineKey, firstKey)
    const switchedKey = frame.lineKey

    const settled = {
        kind: "tool-result", seq: 1, time: 4500, callId: "child-2", name: "read", args: readArgs, subCalls: [],
    }
    toolSource.set(toolNode("t1", root([settled]), {start: 1000}))
    frame = latest()
    assert.equal(frame.kind, "tool")
    assert.equal(frame.text, "正在运行代码 · 整体说明")
    assert.notEqual(frame.lineKey, switchedKey)

    stop()
})

test("run_code 生成时的文件预告、实时计数与派发后的正文切换", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([toolMember("t1")]))
    const nodeSources = new Map()
    const calls = []
    const baseValues = {
        code: 'const r = await tools.write({ file_path: "src/demo.ts", content: "one" })',
        description: "更新演示文件",
    }
    const {args, state} = makeArgs(baseValues, {preparing: true, calls})
    const root = phase => runningRoot("run_code", args, {callId: "call-run", phase, time: 5000})
    const toolSource = createSource(toolNode("t1", root("preparing"), {start: 4500}))
    nodeSources.set("t1", toolSource)
    connectFlow(slots, {groupSource, nodeSources})
    let live = true
    const {latest, stop} = startWatcher(slots, {liveDiff: () => live})

    const intent = readFileIntent(state.values.code)
    assert.notEqual(intent, null)
    let frame = latest()
    assert.equal(frame.kind, "file")
    assert.ok(frame.text.startsWith("正在写入"))
    assert.ok(frame.text.includes("src/demo.ts"))
    assert.ok(!frame.text.includes("预计"))
    assert.equal(frame.added, intent.added)
    assert.equal(frame.removed, intent.removed)
    assert.equal(frame.onlyThinking, false)
    assert.equal(frame.startTime, 4500)
    assert.deepEqual(calls.find(([, key]) => key === "code"), ["textPrefix", "code", 65537])
    const fileKey = frame.lineKey

    state.values.code = 'const r = await tools.write({ file_path: "src/demo.ts", content: "one\\ntwo" })'
    toolSource.set(toolNode("t1", root("preparing"), {start: 4500}))
    const grownIntent = readFileIntent(state.values.code)
    assert.notEqual(grownIntent, null)
    frame = latest()
    assert.equal(frame.kind, "file")
    assert.equal(frame.lineKey, fileKey)
    assert.ok(frame.text.includes("src/demo.ts"))
    assert.equal(frame.added, grownIntent.added)
    assert.equal(frame.removed, grownIntent.removed)

    live = false
    state.values.code = 'const r = await tools.write({ file_path: "src/demo.ts", content: "one\\ntwo\\nthree" })'
    toolSource.set(toolNode("t1", root("preparing"), {start: 4500}))
    frame = latest()
    assert.equal(frame.kind, "file")
    assert.equal(frame.lineKey, fileKey)
    assert.ok(frame.text.includes("src/demo.ts"))
    assert.equal(frame.added, undefined)
    assert.equal(frame.removed, undefined)

    live = true
    state.values.code = 'const r = await tools.bash({ command: "pwd" })'
    toolSource.set(toolNode("t1", root("preparing"), {start: 4500}))
    frame = latest()
    assert.equal(frame.kind, "tool")
    assert.equal(frame.text, "正在运行代码 · 更新演示文件")
    assert.ok(!frame.text.includes("正在写入"))
    assert.notEqual(frame.lineKey, fileKey)
    const toolKey = frame.lineKey

    state.preparing = false
    state.values.code = 'const r = await tools.write({ file_path: "src/demo.ts", content: "one" })'
    toolSource.set(toolNode("t1", root("start"), {start: 4500}))
    frame = latest()
    assert.equal(frame.kind, "tool")
    assert.equal(frame.text, "正在运行代码 · 更新演示文件")
    assert.ok(!frame.text.includes("正在写入"))
    assert.equal(frame.added, undefined)
    assert.equal(frame.removed, undefined)
    assert.equal(frame.lineKey, toolKey)

    stop()
})

test("直接编辑分批显示增删行，派发后用宿主差异统计扣除上下文", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([toolMember("t1")]))
    const {args, state} = makeArgs({file_path: "a.ts", old_string: "shared\nold\n"})
    args.complete = key => key === "file_path" || !state.preparing
    const edit = phase => toolNode("t1", runningRoot("edit", args, {phase}))
    const source = createSource(edit("preparing"))
    connectFlow(slots, {groupSource, nodeSources: new Map([["t1", source]])})
    let live = true
    const calls = []
    const {latest, stop} = startWatcher(slots, {
        liveDiff: () => live,
        countDiff: hunks => {
            calls.push(hunks)
            return {added: 2, removed: 1}
        },
    })
    const key = latest().lineKey
    assert.equal(latest().text, "正在编辑 a.ts")
    assert.deepEqual([latest().added, latest().removed], [0, 2])
    state.values.new_string = "shared\nnew\nextra"
    source.set(edit("preparing"))
    assert.equal(latest().lineKey, key)
    assert.deepEqual([latest().added, latest().removed], [3, 2])
    live = false
    source.set(edit("preparing"))
    assert.deepEqual([latest().added, latest().removed], [undefined, undefined])
    assert.equal(calls.length, 0)
    state.preparing = false
    source.set(edit("start"))
    assert.equal(latest().lineKey, key)
    assert.deepEqual(calls, [[{path: "a.ts", oldText: "shared\nold\n", newText: "shared\nnew\nextra"}]])
    assert.deepEqual([latest().added, latest().removed], [2, 1])
    stop()
})

test("程序行未展开时，真实子调用仍按文件参数显示行数，切换工具不残留", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([toolMember("t1")]))
    const nested = (name, input) => toolNode("t1", runningRoot("run_code", undefined, {subCalls: [
        {...runningRoot(name, undefined, {callId: "child-" + name, time: 3000}), argsRaw: JSON.stringify(input)},
    ]}))
    const source = createSource(nested("edit", {file_path: "a.ts", old_string: "a", new_string: "b"}))
    connectFlow(slots, {groupSource, nodeSources: new Map([["t1", source]])})
    const calls = []
    const {latest, stop} = startWatcher(slots, {
        liveDiff: () => false,
        countDiff: hunks => {
            calls.push(hunks)
            return {added: hunks.length, removed: 1}
        },
    })
    assert.equal(latest().kind, "file")
    assert.deepEqual([latest().added, latest().removed], [1, 1])
    assert.deepEqual(calls[0], [{path: "a.ts", oldText: "a", newText: "b"}])
    const input = ["*** Begin Patch", "*** Update File: b.ts", "@@", "-before", "+after",
        "*** Add File: c.ts", "+line", "*** End Patch"].join("\n")
    source.set(nested("apply_patch", {input}))
    assert.equal(latest().text, "正在修改 b.ts · c.ts")
    assert.deepEqual([latest().added, latest().removed], [2, 1])
    assert.deepEqual(calls[1], [
        {path: "b.ts", oldText: "before\n", newText: "after\n"},
        {path: "c.ts", oldText: null, newText: "line\n"},
    ])
    source.set(nested("edit", {file_path: "d.ts", old_string: "a", new_string: "b", replace_all: true}))
    assert.equal(latest().text, "正在编辑 d.ts")
    assert.equal(calls.length, 2)
    assert.deepEqual([latest().added, latest().removed], [undefined, undefined])
    source.set(nested("bash", {}))
    assert.equal(latest().kind, "tool")
    assert.deepEqual([latest().added, latest().removed], [undefined, undefined])
    stop()
})

test("准备态内容先于路径也能显示行数，补丁只读已确认的文件头", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([toolMember("t1")]))
    const preparing = (name, args) => toolNode("t1", runningRoot(name, args, {phase: "preparing"}))
    const source = createSource(preparing("write", makeArgs({content: "a\nb\n"}).args))
    connectFlow(slots, {groupSource, nodeSources: new Map([["t1", source]])})
    const {latest, stop} = startWatcher(slots)
    assert.equal(latest().text, "正在写入文件")
    assert.deepEqual([latest().added, latest().removed], [2, 0])
    const {state, args} = makeArgs({input: "*** Begin Patch\n*** Update File: a."})
    source.set(preparing("apply_patch", args))
    assert.equal(latest().text, "正在编辑文件")
    assert.equal(latest().added, undefined)
    state.values.input += "ts\n@@\n-old\n+new"
    source.set(preparing("apply_patch", args))
    assert.equal(latest().text, "正在修改 a.ts")
    assert.deepEqual([latest().added, latest().removed], [1, 1])
    stop()
})

test("历史已结束组的 closed 帧区分 onlyThinking，并保留本轮开始时间", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([reasoningMember("r1")], {closed: true}))
    const nodeSources = new Map([
        ["r1", createSource(reasoningNode("r1", "历史思考正文", {status: "settled", start: 4321}))],
    ])
    connectFlow(slots, {groupSource, nodeSources})
    const {latest, stop} = startWatcher(slots)

    let frame = latest()
    assert.equal(frame.kind, "closed")
    assert.equal(frame.text, "")
    assert.equal(frame.onlyThinking, true)
    assert.equal(frame.startTime, 4321)

    nodeSources.set("t1", createSource(toolNode("t1", runningRoot("read", makeArgs({file_path: "a"}, {preparing: false}).args), {start: 4321})))
    groupSource.set(groupSnapshot([reasoningMember("r1"), toolMember("t1")], {closed: true}))
    frame = latest()
    assert.equal(frame.kind, "closed")
    assert.equal(frame.text, "")
    assert.equal(frame.onlyThinking, false)
    assert.equal(frame.startTime, 4321)
    stop()
})

test("flow 条目迟到、组源和节点源迟到时按本会话订阅并补齐帧", () => {
    const slots = createSlots()
    const frames = []
    const stop = watchActivity(slots, "session-target", "group:9", true, () => true, frame => frames.push(frame))
    assert.equal(frames.at(-1).kind, "idle")
    assert.equal(frames.at(-1).text, "")
    assert.equal(Object.hasOwn(frames.at(-1), "startTime"), false)
    assert.equal(slots.slotsInjectCalls.length, 0)

    const groupSource = createSource(undefined)
    const nodeSources = new Map()
    const injectCalls = []
    const groupKeyCalls = []
    const nodeKeyCalls = []
    const entry = {
        options: {},
        inject(id) {
            injectCalls.push(id)
            return {
                keyedHooks: {
                    chatGroup(key) {
                        groupKeyCalls.push(key)
                        return key === "group:9" ? groupSource : undefined
                    },
                    chatNode(key) {
                        nodeKeyCalls.push(key)
                        return nodeSources.get(key)
                    },
                },
            }
        },
    }
    slots.setEntries([entry])
    assert.deepEqual(injectCalls, ["session-target"])
    assert.equal(groupKeyCalls.every(key => key === "group:9"), true)
    assert.equal(frames.at(-1).kind, "idle")

    const snapshot = groupSnapshot([reasoningMember("r9")], {turn: 2})
    groupSource.set(snapshot)
    assert.equal(frames.at(-1).kind, "idle")
    assert.equal(frames.at(-1).onlyThinking, true)

    nodeSources.set("r9", createSource(reasoningNode("r9", "迟到的思考", {start: 2222})))
    groupSource.set(snapshot)
    const frame = frames.at(-1)
    assert.equal(frame.kind, "thinking")
    assert.equal(frame.text, "迟到的思考")
    assert.equal(frame.startTime, 2222)
    assert.equal(nodeKeyCalls.every(key => key === "r9"), true)
    stop()
})

test("组快照一时不可读不误判结束，恢复后继续收到新字", () => {
    const slots = createSlots()
    const snapshot = groupSnapshot([reasoningMember("r1")])
    const groupSource = createSource(snapshot)
    const node = createSource(reasoningNode("r1", "第一句"))
    connectFlow(slots, {groupSource, nodeSources: new Map([["r1", node]])})
    const {latest, stop} = startWatcher(slots)
    groupSource.set(undefined)
    assert.equal(latest().kind, "idle")
    groupSource.set(snapshot)
    node.set(reasoningNode("r1", "  <signature>hidden</signature>第二句"))
    assert.equal(latest().text, "第二句")
    stop()
})

test("新成员先订阅再读取，移除成员注销旧源，dispose 释放全部订阅", () => {
    const events = []
    const trackedSource = (initial, name) => {
        const listeners = new Set()
        const source = {
            value: initial,
            listeners,
            getSnapshot() {
                events.push("get:" + name)
                return source.value
            },
            subscribe(listener) {
                events.push("subscribe:" + name)
                listeners.add(listener)
                return () => {
                    events.push("unsubscribe:" + name)
                    listeners.delete(listener)
                }
            },
            set(next) {
                source.value = next
                for (const listener of [...listeners]) listener()
            },
        }
        return source
    }
    const slots = createSlots()
    const groupSource = trackedSource(groupSnapshot([toolMember("t1")]), "group")
    const node1 = trackedSource(toolNode("t1", runningRoot("read", makeArgs({file_path: "a"}, {preparing: false}).args)), "t1")
    const nodeSources = new Map([["t1", node1]])
    connectFlow(slots, {groupSource, nodeSources})
    const {frames, stop} = startWatcher(slots)

    const t1Events = events.filter(event => event.endsWith(":t1"))
    assert.equal(t1Events[0], "subscribe:t1")
    assert.ok(t1Events.indexOf("subscribe:t1") < t1Events.indexOf("get:t1"))

    events.length = 0
    const node2 = trackedSource(toolNode("t2", runningRoot("bash", makeArgs({command: "ls"}, {preparing: false}).args, {callId: "c2"})), "t2")
    nodeSources.set("t2", node2)
    groupSource.set(groupSnapshot([toolMember("t1"), toolMember("t2")]))
    const t2Events = events.filter(event => event.endsWith(":t2"))
    assert.equal(t2Events[0], "subscribe:t2")
    assert.ok(t2Events.indexOf("subscribe:t2") < t2Events.indexOf("get:t2"))
    assert.equal(frames.at(-1).text, "正在运行命令 · ls")

    events.length = 0
    groupSource.set(groupSnapshot([toolMember("t2")]))
    assert.ok(events.includes("unsubscribe:t1"))
    assert.equal(node1.listeners.size, 0)
    assert.equal(node2.listeners.size, 1)

    events.length = 0
    const frameCount = frames.length
    stop()
    assert.equal(slots.listenerCount(), 0)
    assert.equal(groupSource.listeners.size, 0)
    assert.equal(node2.listeners.size, 0)
    assert.ok(events.includes("unsubscribe:group"))
    assert.ok(events.includes("unsubscribe:t2"))
    node2.set(toolNode("t2", runningRoot("bash", makeArgs({command: "echo"}, {preparing: false}).args, {callId: "c2"})))
    groupSource.set(groupSnapshot([toolMember("t2")], {closed: true}))
    assert.equal(frames.length, frameCount)
})

test("emit 重入触发节点更新时只排下一帧，同帧变化不重复广播", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([reasoningMember("r1")]))
    const reasoningSource = createSource(reasoningNode("r1", "第一行", {start: 100}))
    const nodeSources = new Map([["r1", reasoningSource]])
    connectFlow(slots, {groupSource, nodeSources})
    const frames = []
    const stop = watchActivity(slots, "session-a", "group:1", true, () => true, frame => {
        frames.push(frame)
        if (frames.length === 1 && frame.text === "第一行") {
            reasoningSource.set(reasoningNode("r1", "第一行\n第二行", {start: 100}))
            reasoningSource.set(reasoningNode("r1", "第一行\n第二行", {start: 100}))
        }
        if (frames.length === 2) {
            reasoningSource.set(reasoningNode("r1", "第一行\n第二行", {start: 100}))
        }
    })
    assert.deepEqual(frames.map(frame => frame.kind + ":" + frame.text), ["thinking:第一行", "thinking:第二行"])
    stop()
})

test("源抛错与订阅失败不向外抛，仍用可读快照降级", () => {
    const slots = createSlots()
    const groupSource = {
        getSnapshot() {
            return groupSnapshot([reasoningMember("r1")])
        },
        subscribe() {
            throw new Error("subscribe failed")
        },
    }
    const nodeSources = new Map([[
        "r1",
        {
            getSnapshot() {
                return reasoningNode("r1", "仍可读取的思考", {start: 99})
            },
            subscribe() {
                throw new Error("subscribe failed")
            },
        },
    ]])
    connectFlow(slots, {groupSource, nodeSources})
    let frames = []
    let stop
    assert.doesNotThrow(() => {
        stop = watchActivity(slots, "session-a", "group:1", true, () => true, frame => frames.push(frame))
    })
    assert.equal(frames.at(-1).kind, "thinking")
    assert.equal(frames.at(-1).text, "仍可读取的思考")
    stop()

    const brokenSlots = createSlots()
    const brokenEntry = {
        options: {},
        inject() {
            throw new Error("unknown session")
        },
    }
    brokenSlots.entries = [brokenEntry]
    let brokenFrames = []
    const brokenStop = watchActivity(brokenSlots, "session-broken", "group:1", true, () => true, frame => brokenFrames.push(frame))
    assert.equal(brokenFrames.at(-1).kind, "idle")
    assert.equal(brokenFrames.at(-1).text, "")
    brokenStop()
})

test("工具状态使用中英文进行时文案，未知工具闭合后回退显示名称", () => {
    const slots = createSlots()
    const groupSource = createSource(groupSnapshot([toolMember("t1")]))
    const args = makeArgs({}, {preparing: false}).args
    const nodeSources = new Map([["t1", createSource(toolNode("t1", runningRoot("my_tool", args, {callId: "c1"})))]])
    connectFlow(slots, {groupSource, nodeSources})
    const {latest, stop} = startWatcher(slots)
    assert.equal(latest().text, "正在调用工具 · my_tool")
    stop()

    const englishSlots = createSlots()
    const englishGroup = createSource(groupSnapshot([toolMember("t1")]))
    const englishArgs = makeArgs({command: "ls"}, {preparing: false}).args
    const englishNodes = new Map([["t1", createSource(toolNode("t1", runningRoot("bash", englishArgs, {callId: "c2"})))]])
    connectFlow(englishSlots, {groupSource: englishGroup, nodeSources: englishNodes})
    const english = startWatcher(englishSlots, {chinese: false})
    assert.equal(english.latest().text, "Running commands · ls")
    english.stop()
})
