import type {diffTotals} from "@deepseek-ai/dsh-client-ui-primitives"
import type {NativeSlots} from "../native-entry"
import {MAX_INTENT_LENGTH, readFileCall, readFileIntent, type FileIntent} from "./file-intent"
import type {TurnInfo} from "./turn-plan"

export interface ActivityFrame {
    kind: "thinking" | "tool" | "file" | "idle" | "closed"
    text: string
    lineKey: string
    startTime?: number
    added?: number
    removed?: number
    onlyThinking: boolean
}

const FLOW_SLOT = "conversation.chat.flow"

/** 每轮只在结构变化时读控制行。宿主的 answerStep 才能区分阶段正文和真正的最终答复。 */
export function readTurnInfo(slots: NativeSlots, sessionId: string, nodeKey: string, replies: string[]): TurnInfo {
    if (!nodeKey) return {}
    try {
        const entry = slots.entriesOfSlot(FLOW_SLOT)[0]
        const hooks = recordOf(recordOf(entry?.inject?.(sessionId))?.keyedHooks)
        const chatNode = hooks?.chatNode
        if (typeof chatNode !== "function") return {}
        const read = (key: string) => {
            const source = sourceOf(chatNode(key))
            return source && recordOf(readSnapshot(source))
        }
        const control = read(nodeKey)
        const turn = recordOf(recordOf(control?.location)?.turn)
        const startTime = nodeStartTime(control)
        if (turn?.status !== "closed") return {startTime}
        const reason = recordOf(recordOf(recordOf(turn.end)?.data)?.reason)?.kind
        const interrupted = reason === "aborted" || reason === "interrupted" || reason === "error"
        const answerStep = recordOf(control?.data)?.answerStep
        if (answerStep === null) return {startTime, interrupted, answerKey: null}
        if (typeof answerStep === "number") {
            for (let i = replies.length - 1; i >= 0; i--) {
                const key = replies[i]
                if (key && recordOf(read(key)?.data)?.step === answerStep) return {startTime, interrupted, answerKey: key}
            }
        }
        return {startTime, interrupted}
    } catch {
        return {}
    }
}

export function watchActivity(
    slots: NativeSlots,
    sessionId: string,
    groupKey: string,
    chinese: boolean,
    liveDiff: () => boolean,
    emit: (frame: ActivityFrame) => void,
    countDiff: typeof diffTotals,
): () => void {
    let disposed = false
    let busy = false
    let dirty = false
    let stopSlots: (() => void) | undefined
    let currentEntry: unknown
    let keyedHooks: Record<string, unknown> | undefined
    let groupSource: SourceLike | undefined
    let stopGroup: (() => void) | undefined
    const nodeSubscriptions = new Map<string, NodeSubscription>()
    const nodes = new Map<string, Record<string, unknown>>()
    let memberList: unknown
    let members: NativeMember[] = []
    let cachedTurn: number | undefined
    let cachedStartTime: number | undefined
    let lineSignature = ""
    let lineSequence = 0
    let lineKey = ""
    let lastFrame: ActivityFrame | undefined

    function fallbackDraft(): FrameDraft {
        // 短暂读不到快照不代表结束；只有 closed 才能撤销本组订阅。
        return {
            kind: "idle",
            text: "",
            signature: "idle",
            onlyThinking: false,
            ...(cachedStartTime === undefined ? {} : {startTime: cachedStartTime}),
        }
    }

    function finalizeDraft(draft: FrameDraft): ActivityFrame {
        if (draft.signature !== lineSignature) {
            lineSignature = draft.signature
            lineSequence += 1
            lineKey = groupKey + ":" + lineSequence
        }
        const frame: ActivityFrame = {
            kind: draft.kind,
            text: draft.text,
            lineKey,
            onlyThinking: draft.onlyThinking,
        }
        if (draft.startTime !== undefined) frame.startTime = draft.startTime
        if (draft.added !== undefined) frame.added = draft.added
        if (draft.removed !== undefined) frame.removed = draft.removed
        return frame
    }

    function disposeGroupSource(): void {
        stopGroup?.()
        stopGroup = undefined
        groupSource = undefined
    }

    function disposeNodeSubscriptions(): void {
        for (const subscription of nodeSubscriptions.values()) subscription.stop?.()
        nodeSubscriptions.clear()
        nodes.clear()
        memberList = undefined
        members = []
    }

    function syncFlowEntry(): void {
        let entries: readonly unknown[] = []
        try {
            const currentEntries = slots.entriesOfSlot(FLOW_SLOT)
            entries = Array.isArray(currentEntries) ? currentEntries : []
        } catch (_error) {
            // 宿主槽位尚未声明或读取失败时保持等待，之后由槽位订阅重试
            entries = []
        }
        const nextEntry = entries[0]
        const sameEntry = nextEntry === currentEntry
        if (sameEntry && (nextEntry === undefined || keyedHooks !== undefined)) return
        if (!sameEntry) {
            disposeGroupSource()
            disposeNodeSubscriptions()
            currentEntry = nextEntry
            keyedHooks = undefined
            cachedTurn = undefined
            cachedStartTime = undefined
        }
        const entry = recordOf(nextEntry)
        const inject = entry?.inject
        if (typeof inject !== "function") return
        let injected: unknown
        try {
            injected = Reflect.apply(inject, entry, [sessionId])
        } catch (_error) {
            // 会话绑定不可用时按无源处理，不向其它会话回退
            return
        }
        const injectedRecord = recordOf(injected)
        keyedHooks = injectedRecord === undefined ? undefined : recordOf(injectedRecord.keyedHooks)
    }

    function resolveSource(methodName: "chatGroup" | "chatNode", key: string): SourceLike | undefined {
        if (keyedHooks === undefined) return undefined
        const method = keyedHooks[methodName]
        if (typeof method !== "function") return undefined
        let raw: unknown
        try {
            raw = Reflect.apply(method, keyedHooks, [key])
        } catch (_error) {
            return undefined
        }
        return sourceOf(raw)
    }

    function subscribeSource(source: SourceLike, listener: () => void): (() => void) | undefined {
        try {
            const stop = source.subscribe(listener)
            return typeof stop === "function" ? stop : undefined
        } catch (_error) {
            // 源可读但无法订阅时仍保留当次快照，避免整个组头失败
            return undefined
        }
    }

    function subscribeGroupSource(): void {
        const source = resolveSource("chatGroup", groupKey)
        if (source === undefined) return
        groupSource = source
        stopGroup = subscribeSource(source, refresh)
    }

    function readNode(key: string, source: SourceLike): void {
        const value = recordOf(readSnapshot(source))
        if (value) nodes.set(key, value)
        else nodes.delete(key)
    }

    function syncNodeSubscriptions(members: readonly NativeMember[]): void {
        const presentKeys = new Set<string>()
        for (const member of members) presentKeys.add(member.key)
        for (const [key, subscription] of nodeSubscriptions) {
            if (presentKeys.has(key)) continue
            subscription.stop?.()
            nodeSubscriptions.delete(key)
            nodes.delete(key)
        }
        for (const key of presentKeys) {
            const existing = nodeSubscriptions.get(key)
            if (existing) {
                if (!existing.stop) readNode(key, existing.source)
                continue
            }
            const source = resolveSource("chatNode", key)
            if (source === undefined) continue
            const stop = subscribeSource(source, () => {
                if (disposed || nodeSubscriptions.get(key)?.source !== source) return
                readNode(key, source)
                refresh()
            })
            nodeSubscriptions.set(key, {source, stop})
            readNode(key, source)
        }
    }

    function readFrame(): ActivityFrame {
        if (!keyedHooks) syncFlowEntry()
        if (groupSource === undefined) subscribeGroupSource()
        const groupValue = groupSource === undefined ? undefined : readSnapshot(groupSource)
        const group = recordOf(groupValue)
        if (!group) {
            disposeNodeSubscriptions()
            return finalizeDraft(fallbackDraft())
        }
        const data = recordOf(group.data)
        const turn = numberValue(data?.turn)
        if (cachedTurn !== turn) {
            cachedTurn = turn
            cachedStartTime = undefined
        }
        // 组的成员列表不随每个思考增量重建。历史组只读首个可用时钟，不启动逐成员订阅。
        const closed = data?.closed === true
        const changed = memberList !== group.members
        if (changed) {
            memberList = group.members
            members = readMembers(group)
        }
        if (!closed && (changed || nodeSubscriptions.size !== members.length)) syncNodeSubscriptions(members)
        if (closed && cachedStartTime === undefined && members[0]) {
            const key = members[0].key
            const source = resolveSource("chatNode", key)
            if (source) readNode(key, source)
        }
        cachedStartTime ??= readTurnStartTime(members, nodes)
        const startTime = cachedStartTime
        const onlyThinking = computeOnlyThinking(members, nodes)
        if (closed) {
            disposeNodeSubscriptions()
            return finalizeDraft({
                kind: "closed",
                text: "",
                signature: "closed",
                onlyThinking,
                ...(startTime === undefined ? {} : {startTime}),
            })
        }

        const runningTool = findLatestRunningTool(members, nodes)
        if (runningTool !== undefined) {
            const block = runningTool.block
            const name = normalizeInline(stringValue(block.name))
            const callId = stringValue(block.callId)
            const args = recordOf(block.args)
            const preparing = block.phase === "preparing"
            if (name === "write" || name === "edit" || name === "apply_patch") {
                const intent = readFileCall(name, block, !preparing || liveDiffOn(liveDiff), countDiff)
                return finalizeDraft(buildFileDraft(intent, callId || runningTool.memberKey, onlyThinking, startTime))
            }
            if (name === "run_code" && preparing) {
                const code = args && argTextPrefix(args, "code", MAX_INTENT_LENGTH + 1)
                const intent = code ? readFileIntent(code) : null
                if (intent) {
                    const preview = liveDiffOn(liveDiff) ? intent : {tool: intent.tool, path: intent.path}
                    return finalizeDraft(buildFileDraft(preview, callId || runningTool.memberKey, onlyThinking, startTime))
                }
            }
            const activity = toolActivity(name)
            let detail = readToolDetail(args)
            if (detail === "" && activity === "tools" && name !== "" && args !== undefined && argClosed(args)) {
                detail = boundHead(name, MAX_TEXT_UNITS)
            }
            const label = toolLabel(activity, chinese)
            const text = boundHead(detail === "" ? label : label + " · " + detail, MAX_TEXT_UNITS)
            const identity = callId !== ""
                ? callId
                : runningTool.memberKey + ":" + name + ":" + (numberValue(block.time) ?? 0)
            return finalizeDraft({
                kind: "tool",
                text,
                signature: JSON.stringify(["tool", identity, name]),
                onlyThinking,
                ...(startTime === undefined ? {} : {startTime}),
            })
        }

        const reasoning = findLatestLiveReasoning(members, nodes)
        if (reasoning !== undefined) {
            if (reasoning.kind === "line") {
                return finalizeDraft({
                    kind: "thinking",
                    text: boundTail(reasoning.text, MAX_TEXT_UNITS),
                    signature: JSON.stringify(["thinking", reasoning.nodeKey, reasoning.blockIndex, reasoning.lineIndex]),
                    onlyThinking,
                    ...(startTime === undefined ? {} : {startTime}),
                })
            }
            return finalizeDraft({
                kind: "thinking",
                text: "",
                signature: JSON.stringify(["thinking", reasoning.nodeKey, reasoning.blockIndex, "hidden"]),
                onlyThinking,
                ...(startTime === undefined ? {} : {startTime}),
            })
        }

        return finalizeDraft({
            kind: "idle",
            text: "",
            signature: "idle",
            onlyThinking,
            ...(startTime === undefined ? {} : {startTime}),
        })
    }

    function buildFileDraft(
        intent: FileIntent,
        identity: string,
        onlyThinking: boolean,
        startTime: number | undefined,
    ): FrameDraft {
        const {tool, added, removed} = intent
        const path = normalizeInline(intent.path)
        const text = path ? formatFileText(fileIntentVerb(tool, chinese), path) : toolLabel(toolActivity(tool), chinese)
        return {
            kind: "file",
            text,
            signature: JSON.stringify(["file", identity, tool, path]),
            onlyThinking,
            ...(startTime === undefined ? {} : {startTime}),
            ...(added === undefined ? {} : {added}),
            ...(removed === undefined ? {} : {removed}),
        }
    }

    function refresh(): void {
        if (disposed) return
        if (busy) {
            dirty = true
            return
        }
        busy = true
        try {
            do {
                dirty = false
                if (disposed) break
                let frame: ActivityFrame
                try {
                    frame = readFrame()
                } catch (_error) {
                    // 单个源或异常载荷不能打断组头，降级成空帧后等下一次更新恢复
                    frame = finalizeDraft(fallbackDraft())
                }
                if (lastFrame !== undefined && sameFrame(lastFrame, frame)) continue
                lastFrame = frame
                try {
                    emit(frame)
                } catch (_error) {
                    // 外壳回调失败不能反向打断宿主源的发布或订阅
                }
            } while (dirty && !disposed)
        } finally {
            busy = false
        }
    }

    try {
        const stop = slots.subscribe(FLOW_SLOT, () => {
            if (disposed) return
            syncFlowEntry()
            refresh()
        })
        if (typeof stop === "function") stopSlots = stop
    } catch (_error) {
        // 槽位订阅失败时仍做一次当前读取，不能因此不显示组头
        stopSlots = undefined
    }
    refresh()

    return () => {
        if (disposed) return
        disposed = true
        if (stopSlots !== undefined) {
            try {
                stopSlots()
            } catch (_error) {
                // 槽位已销毁时注销失败无需继续抛出
            }
        }
        stopSlots = undefined
        disposeGroupSource()
        disposeNodeSubscriptions()
    }
}

interface SourceLike {
    getSnapshot: () => unknown
    subscribe: (listener: () => void) => (() => void) | undefined
}

interface NodeSubscription {
    source: SourceLike
    stop: (() => void) | undefined
}

interface NativeMember {
    key: string
    groupPart: string | undefined
}

interface FrameDraft {
    kind: ActivityFrame["kind"]
    text: string
    signature: string
    onlyThinking: boolean
    startTime?: number
    added?: number
    removed?: number
}

interface ReasoningLine {
    kind: "line"
    nodeKey: string
    blockIndex: number
    lineIndex: number
    text: string
}

interface HiddenReasoning {
    kind: "hidden"
    nodeKey: string
    blockIndex: number
}

type ReasoningView = ReasoningLine | HiddenReasoning

type ToolActivity = "read" | "readImage" | "search" | "write" | "edit" | "commands" | "code"
    | "webSearch" | "webFetch" | "subagents" | "plan" | "questions" | "tools"

const MAX_TEXT_UNITS = 160
const ARGUMENT_PREFIX_CHARS = 512
const MAX_TOOL_DEPTH = 256
const SIGNATURE_OPEN = "<signature>"
const SIGNATURE_CLOSE = "</signature>"

const DETAIL_KEYS = [
    "title", "description", "objective", "task", "task_name", "name", "question", "questions", "prompt", "message",
    "command", "cmd", "queries", "query", "pattern", "url", "uri", "file_path", "path", "target", "action", "status",
] as const

const TOOL_LABELS: Record<ToolActivity, {chinese: string; english: string}> = {
    read: {chinese: "正在读取文件", english: "Reading files"},
    readImage: {chinese: "正在读取图片", english: "Reading images"},
    write: {chinese: "正在写入文件", english: "Writing files"},
    search: {chinese: "正在搜索代码", english: "Searching code"},
    edit: {chinese: "正在编辑文件", english: "Editing files"},
    commands: {chinese: "正在运行命令", english: "Running commands"},
    code: {chinese: "正在运行代码", english: "Running code"},
    webSearch: {chinese: "正在搜索网页", english: "Searching the web"},
    webFetch: {chinese: "正在访问网页", english: "Visiting web pages"},
    subagents: {chinese: "正在协调子智能体", english: "Coordinating subagents"},
    plan: {chinese: "正在更新计划", english: "Updating the plan"},
    questions: {chinese: "等待你的操作", english: "Waiting for your action"},
    tools: {chinese: "正在调用工具", english: "Calling tools"},
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
    return value as Record<string, unknown>
}

function stringValue(value: unknown): string {
    return typeof value === "string" ? value : ""
}

function numberValue(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function normalizeInline(text: string): string {
    return text.replace(/\s+/g, " ").trim()
}

function boundHead(text: string, maxUnits: number): string {
    const units = Array.from(text)
    if (units.length <= maxUnits) return text
    return units.slice(0, Math.max(1, maxUnits - 1)).join("") + "…"
}

function boundTail(text: string, maxUnits: number): string {
    const units = Array.from(text)
    if (units.length <= maxUnits) return text
    return "…" + units.slice(units.length - Math.max(1, maxUnits - 1)).join("")
}

function formatFileText(verb: string, path: string): string {
    const room = Math.max(1, MAX_TEXT_UNITS - Array.from(verb).length - 1)
    return verb + " " + boundTail(path, room)
}

function sameFrame(left: ActivityFrame, right: ActivityFrame): boolean {
    return left.kind === right.kind
        && left.text === right.text
        && left.lineKey === right.lineKey
        && left.startTime === right.startTime
        && left.added === right.added
        && left.removed === right.removed
        && left.onlyThinking === right.onlyThinking
}

function sourceOf(value: unknown): SourceLike | undefined {
    const source = recordOf(value)
    if (typeof source?.getSnapshot !== "function" || typeof source.subscribe !== "function") return undefined
    return value as SourceLike
}

function readSnapshot(source: SourceLike): unknown {
    try {
        return source.getSnapshot()
    } catch (_error) {
        return undefined
    }
}

function readMembers(group: Record<string, unknown>): NativeMember[] {
    if (!Array.isArray(group.members)) return []
    const members: NativeMember[] = []
    for (const value of group.members) {
        const member = recordOf(value)
        if (member === undefined) continue
        const key = stringValue(member.key)
        if (key === "") continue
        members.push({
            key,
            groupPart: typeof member.groupPart === "string" ? member.groupPart : undefined,
        })
    }
    return members
}

function nodeStartTime(node: Record<string, unknown> | undefined): number | undefined {
    const location = recordOf(node?.location)
    const start = recordOf(location?.turn)?.start
    return typeof start === "number" ? start : numberValue(recordOf(start)?.time)
}

function readTurnStartTime(
    members: readonly NativeMember[],
    nodes: ReadonlyMap<string, Record<string, unknown>>,
): number | undefined {
    for (const member of members) {
        const time = nodeStartTime(nodes.get(member.key))
        if (time !== undefined) return time
    }
    return undefined
}

function computeOnlyThinking(
    members: readonly NativeMember[],
    nodes: ReadonlyMap<string, Record<string, unknown>>,
): boolean {
    if (members.length === 0) return false
    for (const member of members) {
        if (member.groupPart === "reasoning") continue
        if (member.groupPart !== undefined) return false
        const node = nodes.get(member.key)
        if (node === undefined || stringValue(node.kind) !== "assistant-step") return false
        const data = recordOf(node.data)
        const blocks = data !== undefined && Array.isArray(data.blocks) ? data.blocks : []
        let hasReasoning = false
        for (const value of blocks) {
            const block = recordOf(value)
            if (block !== undefined && stringValue(block.kind) === "reasoning") {
                hasReasoning = true
                break
            }
        }
        if (!hasReasoning) return false
    }
    return true
}

function findLatestRunningTool(
    members: readonly NativeMember[],
    nodes: ReadonlyMap<string, Record<string, unknown>>,
): {block: Record<string, unknown>; memberKey: string} | undefined {
    const visitedObjects = new Set<object>()
    const seenCallIds = new Set<string>()
    let latest: {block: Record<string, unknown>; memberKey: string} | undefined
    let latestTime = -Infinity

    const visit = (block: Record<string, unknown>, memberKey: string, depth: number): void => {
        if (depth > MAX_TOOL_DEPTH || visitedObjects.has(block)) return
        visitedObjects.add(block)
        const callId = stringValue(block.callId)
        if (callId !== "") {
            if (seenCallIds.has(callId)) return
            seenCallIds.add(callId)
        }
        if (block.kind !== "tool-result") {
            const rawTime = numberValue(block.time)
            const time = rawTime ?? (latest === undefined ? 0 : latestTime)
            if (time >= latestTime) {
                latest = {block, memberKey}
                latestTime = time
            }
        }
        if (!Array.isArray(block.subCalls)) return
        for (const value of block.subCalls) {
            const child = recordOf(value)
            if (child !== undefined) visit(child, memberKey, depth + 1)
        }
    }

    for (const member of members) {
        const node = nodes.get(member.key)
        if (node === undefined || stringValue(node.kind) !== "tool-call") continue
        const data = recordOf(node.data)
        const root = data === undefined ? undefined : recordOf(data.root)
        if (root !== undefined && root.kind !== "tool-result") visit(root, member.key, 0)
    }
    return latest
}

function displayableReasoning(text: string): string {
    if (text === "") return ""
    if (text[0] !== "<") return text
    if (SIGNATURE_OPEN.startsWith(text)) return ""
    if (!text.startsWith(SIGNATURE_OPEN)) return text
    const end = text.indexOf(SIGNATURE_CLOSE, SIGNATURE_OPEN.length)
    if (end === -1) return ""
    let start = end + SIGNATURE_CLOSE.length
    while (start < text.length) {
        if (text[start] === "\n") start++
        else if (text[start] === "\r" && text[start + 1] === "\n") start += 2
        else break
    }
    return text.slice(start)
}

function findLatestLiveReasoning(
    members: readonly NativeMember[],
    nodes: ReadonlyMap<string, Record<string, unknown>>,
): ReasoningView | undefined {
    for (let memberIndex = members.length - 1; memberIndex >= 0; memberIndex--) {
        const member = members[memberIndex]
        if (member === undefined) continue
        const node = nodes.get(member.key)
        if (node === undefined || stringValue(node.kind) !== "assistant-step") continue
        const data = recordOf(node.data)
        if (data === undefined) continue
        const status = stringValue(data.status)
        if (status !== "" && status !== "running") continue
        const blocks = Array.isArray(data.blocks) ? data.blocks : []
        for (let blockIndex = blocks.length - 1; blockIndex >= 0; blockIndex--) {
            const block = recordOf(blocks[blockIndex])
            if (block === undefined || stringValue(block.kind) !== "reasoning") continue
            const raw = typeof block.text === "string" ? block.text : ""
            const displayable = displayableReasoning(raw.trimStart()).trimEnd()
            // 从尾部取有限窗口，行起点作为换行标识。不要逐 token 拆分整段历史。
            let end = displayable.length
            while (end > 0) {
                const lineIndex = 1 + Math.max(displayable.lastIndexOf("\n", end - 1), displayable.lastIndexOf("\r", end - 1))
                const from = Math.max(lineIndex, end - MAX_TEXT_UNITS * 3)
                const text = normalizeInline(displayable.slice(from, end).replaceAll("**", ""))
                if (text) return {kind: "line", nodeKey: member.key, blockIndex, lineIndex, text}
                end = lineIndex - 1
            }
            return {kind: "hidden", nodeKey: member.key, blockIndex}
        }
    }
    return undefined
}

function toolActivity(name: string): ToolActivity {
    if (name === "read") return "read"
    if (name === "read_image") return "readImage"
    if (name === "grep" || name === "glob" || name.endsWith("_inspect")) return "search"
    if (name === "write") return "write"
    if (name === "edit" || name === "apply_patch") return "edit"
    if (["bash", "pwsh", "exec_command", "write_stdin"].includes(name) || name.startsWith("terminal_")) return "commands"
    if (name === "run_code" || name === "cua_run_code") return "code"
    if (name === "web_search") return "webSearch"
    if (name === "web_fetch") return "webFetch"
    if (name === "subagent" || name.startsWith("subagent_")) return "subagents"
    if (["todo_write", "create_goal", "update_goal", "get_goal"].includes(name)) return "plan"
    if (name === "ask_user_question" || name === "request_user_input") return "questions"
    return "tools"
}

function toolLabel(activity: ToolActivity, chinese: boolean): string {
    const labels = TOOL_LABELS[activity]
    return chinese ? labels.chinese : labels.english
}

function fileIntentVerb(tool: "write" | "edit" | "apply_patch", chinese: boolean): string {
    if (tool === "write") return chinese ? "正在写入" : "Writing"
    if (tool === "edit") return chinese ? "正在编辑" : "Editing"
    return chinese ? "正在修改" : "Updating"
}

function liveDiffOn(liveDiff: () => boolean): boolean {
    try {
        return liveDiff() === true
    } catch (_error) {
        return false
    }
}

function argHas(args: Record<string, unknown>, key: string): boolean {
    const method = args.has
    if (typeof method !== "function") return true
    try {
        return Reflect.apply(method, args, [key]) === true
    } catch (_error) {
        return false
    }
}

function argClosed(args: Record<string, unknown>): boolean {
    const method = args.closed
    if (typeof method !== "function") return false
    try {
        return Reflect.apply(method, args, []) === true
    } catch (_error) {
        return false
    }
}

function argValue(args: Record<string, unknown>, key: string): unknown {
    const method = args.value
    if (typeof method !== "function") return undefined
    try {
        return Reflect.apply(method, args, [key])
    } catch (_error) {
        return undefined
    }
}

function argTextPrefix(args: Record<string, unknown>, key: string, maxLength: number): string | undefined {
    const prefixMethod = args.textPrefix
    if (typeof prefixMethod === "function") {
        try {
            const value = Reflect.apply(prefixMethod, args, [key, maxLength])
            return typeof value === "string" ? value : undefined
        } catch (_error) {
            return undefined
        }
    }
    const textMethod = args.text
    if (typeof textMethod !== "function") return undefined
    try {
        const value = Reflect.apply(textMethod, args, [key])
        return typeof value === "string" ? value.slice(0, maxLength) : undefined
    } catch (_error) {
        return undefined
    }
}

function normalizeDetailValue(value: unknown): string {
    if (typeof value === "string") return value
    if (!Array.isArray(value)) return ""
    if (!value.every(item => typeof item === "string")) return ""
    return value.join(", ")
}

function questionDetail(value: unknown): string {
    if (!Array.isArray(value)) return ""
    for (const item of value) {
        const question = recordOf(item)
        if (question === undefined) continue
        const text = question.question
        if (typeof text !== "string") continue
        const normalized = normalizeInline(text)
        if (normalized !== "") return normalized
    }
    return ""
}

function readToolDetail(
    args: Record<string, unknown> | undefined,
): string {
    if (args !== undefined) {
        for (const key of DETAIL_KEYS) {
            if (!argHas(args, key)) continue
            if (key === "questions") {
                const detail = normalizeInline(questionDetail(argValue(args, "questions")))
                if (detail !== "") return boundHead(detail, MAX_TEXT_UNITS)
                continue
            }
            const prefix = argTextPrefix(args, key, ARGUMENT_PREFIX_CHARS)
            if (prefix !== undefined) {
                const detail = normalizeInline(prefix)
                if (detail !== "") return boundHead(detail, MAX_TEXT_UNITS)
                continue
            }
            const detail = normalizeInline(normalizeDetailValue(argValue(args, key)))
            if (detail !== "") return boundHead(detail, MAX_TEXT_UNITS)
        }
    }
    return ""
}
