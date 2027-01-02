/** 原生文件变更行和简洁组头共用参数解析、流式计数和派发后的差异片段。 */
import type {DiffHunk} from "@deepseek-ai/dsh-client-ui-primitives"

export interface FileArgs {
    has(key: string): boolean

    // 字段的收尾定界符到了没有，没到说明文本还缺尾巴
    complete(key: string): boolean

    text(key: string): string | undefined
    value?(key: string): unknown
}

// 解析原始参数 JSON：流式中途截断或不是对象时给 null
export function parseArgs(argsRaw: string): Record<string, unknown> | null {
    let parsedJson: unknown
    try {
        parsedJson = JSON.parse(argsRaw)
    } catch {
        return null
    }
    if (typeof parsedJson !== "object" || parsedJson === null || Array.isArray(parsedJson)) return null
    return parsedJson as Record<string, unknown>
}

// 目标路径：先读参数视图（准备态可能还不完整），再退回派发后的原始参数
export function argumentPath(view: FileArgs | undefined, parsedArgs: Record<string, unknown> | null): string | undefined {
    return viewPath(view) ?? (parsedArgs === null ? undefined : pickString(parsedArgs, ["path", "file_path"]))
}

// 从调用参数派生改动：write 是整份内容，edit 是那一对替换
// 参数这一侧不校验沙箱升级字段：dsh 0.2.1-alpha.1 把这道校验从客户端删掉了，它取决于会话沙箱模式、
// 只有 Host 知道，客户端自己猜只会误杀合法行；它与内置同序，只看路径与字段类型
export function intendedHunks(name: string, parsedArgs: Record<string, unknown> | null): DiffHunk[] | null {
    if (parsedArgs === null) return null
    const path = pickString(parsedArgs, ["path", "file_path"])
    if (path === undefined) return null
    if (name === "write") {
        const content = parsedArgs.content
        return typeof content === "string" ? [{path, oldText: null, newText: content}] : null
    }
    if (name !== "edit") return null
    const oldText = parsedArgs.old_string
    const newText = parsedArgs.new_string
    if (typeof oldText !== "string" || typeof newText !== "string") return null
    const replaceAll = parsedArgs.replace_all
    if (replaceAll !== undefined && typeof replaceAll !== "boolean") return null
    return [{path, oldText: oldText === "" ? null : oldText, newText}]
}

// 从参数视图派生改动：准备态唯一拿得到的材料就是视图给出的字段文本，已解码，可能还没收尾
// write 用已收到的那一截内容，与结算后 diffTotals 的计数恒等；edit 要两个字段都收尾才画，
// 行级匹配在部分文本上没有稳定答案，半截 new 会先被算成删除、等字段收尾又变回来，宁可不画
export function streamedHunks(name: string, view: FileArgs | undefined): DiffHunk[] | null {
    if (view === undefined) return null
    const path = viewPath(view)
    if (path === undefined) return null
    if (name === "write") {
        if (!view.has("content")) return null
        const content = view.text("content")
        return content === undefined ? null : [{path, oldText: null, newText: content}]
    }
    if (name !== "edit") return null
    if (!view.complete("old_string") || !view.complete("new_string")) return null
    const oldText = view.text("old_string")
    const newText = view.text("new_string")
    if (oldText === undefined || newText === undefined) return null
    return [{path, oldText: oldText === "" ? null : oldText, newText}]
}

// 准备态那两个数：write 是已收到的内容行数对 0，edit 是已收到的新文本行数对旧文本行数，两段各自数原始行数，
// 所以都只往上长，结算之后再按真实 diff 修正一次（行级 diff 在部分文本上没有稳定答案，不用它）
//
// 两个字段各自到、各自开始数，不等另一半：等齐才画意味着要等参数里靠后的那个字段，实测滞后 4.5–6.8 s
// （同一段参数流里 KB 在 96 ms 就显示）；先到的那一半先报数，等齐反而会把数过的那一半重报一次，读数往回跳
export function streamedTotals(name: string, view: FileArgs | undefined): { added: number, removed: number } | null {
    if (view === undefined) return null
    if (name === "write") {
        return view.has("content") ? {added: streamedLineCount(view, "content"), removed: 0} : null
    }
    if (name !== "edit") return null
    const hasOld = view.has("old_string")
    const hasNew = view.has("new_string")
    if (!hasOld && !hasNew) return null
    return {
        added: hasNew ? streamedLineCount(view, "new_string") : 0,
        removed: hasOld ? streamedLineCount(view, "old_string") : 0,
    }
}

// 按顺序取第一个非空字符串字段
function pickString(parsedArgs: Record<string, unknown>, keys: readonly string[]): string | undefined {
    for (const key of keys) {
        const fieldValue = parsedArgs[key]
        if (typeof fieldValue === "string" && fieldValue !== "") return fieldValue
    }
    return undefined
}

// 路径的视图读法，与内置的文件变更行同一条规则：字段收尾了才算数，解码失败（转义不完整）也当没有
function viewPath(view: FileArgs | undefined): string | undefined {
    if (view === undefined) return undefined
    for (const key of ["path", "file_path"]) {
        if (!view.has(key) || !view.complete(key)) continue
        const text = view.text(key)
        if (text !== undefined && text !== "") return text
    }
    return undefined
}

// 每份参数视图、每个字段一份行数记忆：视图是原地追加的，所以只数新来的那一截
// 键必须带上字段名，edit 那一对字段各数各的，共用一个键会互相算错
const lineCountMap = new WeakMap<object, Map<string, { length: number, lines: number }>>()

// 内容字段已收到的行数，按 dsh 自己的口径：末尾那个换行是行终止符、不算新的一行，正文为空是零行
// 流式期每一批都要问一次，所以记住上一次数到哪、数出多少行，只扫新来的后缀；视图被换成新的一份
// （字段收尾，或 settle 用权威文本替换）时记忆自然落空，整段重数一次
export function streamedLineCount(view: FileArgs | undefined, key: string): number {
    if (view === undefined) return 0
    let memory = lineCountMap.get(view)
    if (memory === undefined) {
        memory = new Map()
        lineCountMap.set(view, memory)
    }
    const remembered = memory.get(key)
    const text = view.text(key)
    // 转义序列还在路上时这个字段解码不出来，那不能读成这一段是空的：参数只追加，归零就是一次假的回落
    if (text === undefined) return remembered?.lines ?? 0
    const body = text.endsWith("\n") ? text.slice(0, -1) : text
    if (body === "") return 0
    let lines = remembered?.lines ?? 1
    for (let at = remembered?.length ?? 0; at < body.length; at++) if (body[at] === "\n") lines++
    memory.set(key, {length: body.length, lines})
    return lines
}
