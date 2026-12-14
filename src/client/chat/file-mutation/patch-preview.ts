import type {DiffHunk} from "@deepseek-ai/dsh-client-ui-primitives"

interface PatchFile {
    kind: "add" | "update" | "delete"
    path: string
    moveTo?: string | undefined
    headerStart: number
    bodyStart: number
}

export interface PatchPreview {
    files: PatchFile[]
    added: number
    removed: number
    length: number
    end: number | null
}

// 准备态只记录路径和行数。参数视图原地追加，转义未收齐时沿用上一帧
export function readPatch(input: string | undefined, view?: object): PatchPreview | null {
    const previous = view === undefined ? undefined : patchStreams.get(view)
    if (input === undefined) return previous?.preview ?? null
    const cursor = previous !== undefined && input.length >= previous.preview.length ? previous : undefined
    let lineStart = cursor?.lineStart ?? 0
    let scanFrom = cursor?.preview.length ?? 0
    let started = cursor?.started ?? false
    let end = cursor?.preview.end ?? null
    let added = cursor?.added ?? 0
    let removed = cursor?.removed ?? 0
    const files = cursor?.preview.files.slice() ?? []
    while (end === null && lineStart < input.length) {
        const newline = input.indexOf("\n", scanFrom)
        if (newline < 0 && view !== undefined) break
        const start = lineStart
        lineStart = newline < 0 ? input.length : newline + 1
        scanFrom = lineStart
        const file = files.at(-1)
        const prefix = input[start]
        if (started && file !== undefined && file.kind !== "delete") {
            if (prefix === "+") {
                added++
                continue
            }
            if (prefix === "-" && file.kind === "update") {
                removed++
                continue
            }
            // 更新段前导空格表示上下文，正文可能恰好是一条补丁指令
            if (file.kind === "update" && prefix !== "*") continue
        }
        const header = input.slice(start, lineStart).trim()
        if (!started) {
            started = header === "*** Begin Patch"
            continue
        }
        if (header === "*** End Patch") {
            end = start
            break
        }
        if (file?.kind === "update" && header.startsWith("*** Move to: ")) {
            files[files.length - 1] = {...file, moveTo: header.slice("*** Move to: ".length), bodyStart: lineStart}
            continue
        }
        const match = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(header)
        if (!match?.[2]) continue
        const kind = match[1] === "Add" ? "add" : match[1] === "Update" ? "update" : "delete"
        files.push({kind, path: match[2], headerStart: start, bodyStart: lineStart})
    }
    const preview = {files, added, removed, length: input.length, end}
    if (view !== undefined) {
        patchStreams.set(view, {lineStart, started, added, removed, preview})
        // 未结束的一行只看首字符，换行到达后才计入游标，避免跨批重复计数
        const file = files.at(-1)
        if (end === null && file !== undefined && file.kind !== "delete") {
            if (input[lineStart] === "+") preview.added++
            if (input[lineStart] === "-" && file.kind === "update") preview.removed++
        }
    }
    return preview
}

// 派发后才拆正文。结算时按补丁的文件顺序摆放真实变更，只给确认完成的新建文件补回缺少的内容
export function patchHunks(
    input: string | undefined,
    preview: PatchPreview | null,
    cwd: string | undefined,
    result?: {applied: DiffHunk[] | null, stopped: boolean, output: string | null},
): DiffHunk[] | null {
    if (input === undefined || preview?.end == null) return result?.applied ?? null
    const byPath = new Map<string, DiffHunk[]>()
    for (const hunk of result?.applied ?? []) {
        const key = pathKey(hunk.path, cwd)
        const group = byPath.get(key) ?? []
        group.push(hunk)
        byPath.set(key, group)
    }
    const completedAdds = new Set<string>()
    if (result?.stopped) {
        // 部分执行的结果里，只有 Completed 段的 A 行能证明文件已经新建
        const completed = result.output?.split(/\r?\nCompleted:\r?\n/)[1]
        for (const line of completed?.split(/\r?\n/) ?? []) {
            if (!/^[AMD] /.test(line)) break
            if (line.startsWith("A ")) completedAdds.add(pathKey(line.slice(2), cwd))
        }
    }
    const hunks: DiffHunk[] = []
    for (const [index, file] of preview.files.entries()) {
        const path = file.moveTo ?? file.path
        const key = pathKey(path, cwd)
        const applied = byPath.get(key)
        if (applied !== undefined) {
            hunks.push(...applied)
            byPath.delete(key)
            continue
        }
        if (file.kind === "delete") continue
        if (result?.stopped && (file.kind !== "add" || !completedAdds.has(key))) continue
        if (result?.applied != null && file.kind !== "add") continue
        const end = preview.files[index + 1]?.headerStart ?? preview.end
        const body = input.slice(file.bodyStart, end).replace(/\r?\n$/, "")
        if (file.kind === "add") {
            const content = body.split(/\r?\n/).filter(line => line.startsWith("+")).map(line => line.slice(1) + "\n")
            hunks.push({path, oldText: null, newText: content.join("")})
            continue
        }
        // 分开每个 @@，以免相距很远的两段被行级 diff 匹配到一起
        for (const section of body.split(/^@@(?: .*)?\r?$/m)) {
            const before: string[] = []
            const after: string[] = []
            for (const line of section.split(/\r?\n/)) {
                if (line.startsWith("-") || line.startsWith(" ")) before.push(line.slice(1) + "\n")
                if (line.startsWith("+") || line.startsWith(" ")) after.push(line.slice(1) + "\n")
            }
            if (before.length || after.length) hunks.push({path, oldText: before.join(""), newText: after.join("")})
        }
    }
    for (const group of byPath.values()) hunks.push(...group)
    return hunks.length === 0 ? null : hunks
}

const patchStreams = new WeakMap<object, {
    lineStart: number
    started: boolean
    added: number
    removed: number
    preview: PatchPreview
}>()

// 参数常用相对路径，执行结果会给绝对路径。只在 Windows 路径上忽略大小写
function pathKey(path: string, cwd: string | undefined): string {
    const absolute = cwd && !/^(?:[A-Za-z]:)?[\\/]/.test(path) ? cwd + "/" + path : path
    const normalized = absolute.replace(/\\/g, "/").replace(/(^|\/)\.\//g, "$1").replace(/\/{2,}/g, "/")
    return /^[A-Za-z]:\//.test(normalized) ? normalized.toLowerCase() : normalized
}
