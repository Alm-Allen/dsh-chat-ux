/** 原生消息仍是聊天流的直接子节点。区间只决定展示位置，绝不改写原消息。 */
export interface TurnRow {
    kind: string
    nodeKey: string
    groupKey: string
    turn: string
    process: boolean
    empty: boolean
    onlyThinking?: boolean | undefined
}

export interface TurnInfo {
    startTime?: number | undefined
    // null 表示宿主确认没有最终答复；undefined 表示快照暂时不可用。
    answerKey?: string | null | undefined
    interrupted?: boolean | undefined
}

export interface TurnSection {
    control: number
    start: number
    end: number
    live: boolean
    info: TurnInfo
    activityKey?: string
    openSegment?: true
}

/** 只把同一轮内的过程组和阶段回复送进滚动区。已接收的输入断段，排队回显不参与分组。 */
export function planTurnSections(
    rows: readonly TurnRow[],
    readInfo: (control: TurnRow, replies: string[], index: number) => TurnInfo,
): TurnSection[] {
    const sections: TurnSection[] = []
    for (let index = 0; index < rows.length; index++) {
        const control = rows[index]
        if (!control || control.kind !== "turn-process" || !control.turn) continue
        const replies: string[] = []
        const starts = [index + 1]
        let end = index + 1
        for (; end < rows.length; end++) {
            const row = rows[end]
            if (!row || row.turn !== control.turn) break
            if (row.kind === "steering" || row.kind === "question-reply" || row.kind === "user" || row.kind === "turn-trigger") {
                starts.push(end + 1)
                continue
            }
            if (row.kind === "assistant-step") replies.push(row.nodeKey)
            if (!row.groupKey && row.kind !== "assistant-step" && !row.process) break
        }
        const info = readInfo(control, replies, index)
        const answer = info.answerKey === undefined ? replies.at(-1) : info.answerKey
        for (const [part, start] of starts.entries()) {
            const last = part === starts.length - 1
            const live = control.empty && last
            const openSegment = control.empty && !last
            let limit = last ? end : (starts[part + 1] ?? end) - 1
            // 正文之后的新思考组本身不可见，但仍然负责更新组头。
            const group = rows[limit - 1]?.groupKey
            if (last && answer) {
                for (let i = limit - 1; i >= start; i--) {
                    if (rows[i]?.nodeKey !== answer || rows[i]?.kind !== "assistant-step") continue
                    // 末段正文先在外面流式展示，不据此判定轮次结束。后续工具出现时再并入同一过程区。
                    if (live && rows.slice(i + 1, limit).some(row => !row.onlyThinking)) break
                    limit = i
                    break
                }
            }
            if (!live && !rows.slice(start, limit).some(row => !row.onlyThinking)) continue
            sections.push({
                control: index, start, end: limit, live, info,
                ...(live ? {activityKey: group || rows[limit - 1]?.groupKey || ""} : {}),
                ...(openSegment ? {openSegment: true} : {}),
            })
        }
        index = end - 1
    }
    return sections
}
