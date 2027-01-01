import {readPatch} from "../file-mutation/patch-preview"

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

function countLines(text: string): number {
    let lines = text.endsWith("\n") ? 0 : 1
    for (let i = 0; i < text.length; i++) if (text[i] === "\n") lines++
    return lines
}
