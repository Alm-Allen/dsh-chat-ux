import type {diffTotals} from "@deepseek-ai/dsh-client-ui-primitives"
import {argumentPath, intendedHunks, parseArgs, streamedHunks, streamedLineCount, streamedTotals, type FileArgs} from "../file-mutation/file-input"
import {patchHunks, readPatch} from "../file-mutation/patch-preview"

export const MAX_INTENT_LENGTH = 65536

export interface FileIntent {
    tool: "write" | "edit" | "apply_patch"
    path: string
    added?: number
    removed?: number
}

// 只从程序开头消费完整、直接的调用。遇到不认识的语法就停，不在注释、字符串或条件分支里搜索工具名
export function readFileIntent(code: string): FileIntent | null {
    if (code.length > MAX_INTENT_LENGTH) return null
    let at = 0
    let intent: FileIntent | null = null
    function take(pattern: RegExp): RegExpExecArray | null {
        pattern.lastIndex = at
        const match = pattern.exec(code)
        if (match) at = pattern.lastIndex
        return match
    }

    function literal(): {text: string; closed: boolean} | null {
        const quote = code[at]
        if (quote !== "\"" && quote !== "'" && quote !== "`") return null
        at++
        let start = at
        let text = ""
        while (at < code.length) {
            const ch = code[at++]
            if (ch === quote) return {text: text + code.slice(start, at - 1), closed: true}
            if (quote === "`" && ch === "$" && code[at] === "{") return null
            if (quote !== "`" && (ch === "\n" || ch === "\r")) return null
            if (ch !== "\\") continue
            text += code.slice(start, at - 1)
            if (at === code.length) return {text, closed: false}
            const escaped = code[at++]!
            if (escaped === "n") text += "\n"
            else if (escaped === "r") text += "\r"
            else if (escaped === "t") text += "\t"
            else if ("\\\"'`/$".includes(escaped)) text += escaped
            else return null
            start = at
        }
        return {text: text + code.slice(start), closed: false}
    }

    while (at < code.length) {
        const call = take(/\s*(?:(inspect)\s*\(\s*|(?:const|let)\s+[$\w]+\s*=\s*)?await\s+tools\.(write|edit|apply_patch)\s*\(\s*\{\s*/y)
        if (!call) return null
        const tool = call[2] as FileIntent["tool"]
        const fields = new Map<string, string>()
        let partial = false
        while (at < code.length && code[at] !== "}") {
            const key = take(/([a-z_]+)\s*:\s*/y)?.[1]
            if (!key && /^[a-z_]*\s*$/.test(code.slice(at))) break
            if (!key || fields.has(key)) return null
            if (key === "replace_all") {
                const flag = take(/(true|false)\s*/y)?.[1]
                if (!flag) {
                    const tail = code.slice(at)
                    if (!"true".startsWith(tail) && !"false".startsWith(tail)) return null
                    partial = true
                }
                fields.set(key, flag ?? "true")
            } else if (at === code.length) break
            else if (key !== "file_path" && take(/\[\s*/y)) {
                const lines: string[] = []
                while (at < code.length && code[at] !== "]") {
                    const item = literal()
                    if (!item) return null
                    lines.push(item.text)
                    if (!item.closed) break
                    if (!take(/\s*,\s*/y)) {
                        take(/\s*/y)
                        if (at < code.length && code[at] !== "]") return null
                        break
                    }
                }
                partial = !take(/\]\s*\.join\(\s*(["'])\\n\1\s*\)\s*/y)
                if (partial) {
                    const suffix = code.slice(at).replace(/\s/g, "")
                    if (!['].join("\\n")', "].join('\\n')"].some(end => end.startsWith(suffix))) return null
                }
                fields.set(key, lines.join("\n"))
            } else {
                const value = literal()
                if (!value) return null
                partial = !value.closed
                if (partial && key === "file_path") return null
                fields.set(key, value.text)
                take(/\s*/y)
            }
            if (partial || at === code.length || code[at] === "}") break
            if (!take(/,\s*/y)) return null
        }
        if (tool === "apply_patch") {
            const input = fields.get("input")
            if (!input) return null
            // 未闭合的路径行不能作为文件名，补丁统计只对应当前文件
            const body = partial ? input.slice(0, input.lastIndexOf("\n") + 1) : input
            const patch = readPatch(body)
            const file = patch?.files.at(-1)
            if (!file || !patch) return null
            intent = {tool, path: file.moveTo ?? file.path}
            const counts = patch.files.length === 1 ? patch : readPatch("*** Begin Patch\n" + body.slice(file.headerStart))
            if (counts?.added) intent.added = counts.added
            if (counts?.removed) intent.removed = counts.removed
        } else {
            const path = fields.get("file_path")
            if (!path?.trim() || /[\r\n\0]/.test(path)) return null
            intent = {tool, path}
            // 全部替换的次数只有执行后才知道；显式目标仍可显示。
            if (fields.get("replace_all") !== "true") {
                const added = fields.get(tool === "edit" ? "new_string" : "content")
                const removed = tool === "edit" ? fields.get("old_string") : undefined
                if (added) intent.added = countLines(added)
                if (removed) intent.removed = countLines(removed)
            }
        }
        if (partial || at === code.length || code[at] !== "}") return intent
        if (!take(/\}\s*\)?\s*/y)) return null
        if (call[1]) take(/\)\s*/y)
        take(/;\s*/y)
    }
    return intent
}

// 只在 code 参数还在书写时累计脚本行数。参数封口后即使仍在生成说明，也不再显示。
export function readCodeLines(block: Record<string, unknown>): number {
    if (block.phase !== "preparing" || !isFileArgs(block.args) || block.args.complete("code")) return 0
    return streamedLineCount(block.args, "code")
}

/** 直接调用和程序子调用走相同的参数视图，不依赖文件变更行是否已展开。 */
export function readFileCall(
    tool: FileIntent["tool"],
    block: Record<string, unknown>,
    showCounts: boolean,
    countDiff: typeof diffTotals,
): FileIntent {
    const preparing = block.phase === "preparing"
    const parsed = !preparing && typeof block.argsRaw === "string" ? parseArgs(block.argsRaw) : null
    const view = isFileArgs(block.args) ? block.args : undefined
    if (tool === "apply_patch") {
        const input = typeof parsed?.input === "string" ? parsed.input : view?.text("input")
        const patch = readPatch(input, preparing ? view : undefined)
        const path = patch?.files.map(file => file.moveTo ?? file.path).join(" · ") ?? ""
        if (!patch || !showCounts) return {tool, path}
        if (preparing) {
            const {added, removed} = patch
            return added || removed ? {tool, path, added, removed} : {tool, path}
        }
        const hunks = patchHunks(input, patch, undefined)
        return {tool, path, ...(hunks && countDiff(hunks))}
    }

    const path = argumentPath(view, parsed) ?? ""
    if (!showCounts) return {tool, path}
    // 全部替换的匹配次数未知，不能把一处替换的行数报作整个文件的统计。
    if (tool === "edit" && (parsed?.replace_all === true || (view?.has("replace_all") && view.value?.("replace_all") !== false))) {
        return {tool, path}
    }
    if (preparing) return {tool, path, ...streamedTotals(tool, view)}
    const hunks = intendedHunks(tool, parsed) ?? streamedHunks(tool, view)
    return {tool, path, ...(hunks && countDiff(hunks))}
}

function isFileArgs(value: unknown): value is FileArgs {
    if (!value || typeof value !== "object") return false
    const args = value as Partial<FileArgs>
    return typeof args.has === "function" && typeof args.complete === "function" && typeof args.text === "function"
}

function countLines(text: string): number {
    let lines = text.endsWith("\n") ? 0 : 1
    for (let i = 0; i < text.length; i++) if (text[i] === "\n") lines++
    return lines
}
