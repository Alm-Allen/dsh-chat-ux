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
    answerOutside?: true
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
        let finalAnswerStarted = false
        if (control.empty && answer) {
            const lastStart = starts.at(-1) ?? index + 1
            for (let i = end - 1; i >= lastStart; i--) {
                if (rows[i]?.nodeKey !== answer || rows[i]?.kind !== "assistant-step") continue
                finalAnswerStarted = !rows.slice(i + 1, end).some(row => !row.onlyThinking)
                break
            }
        }
        for (const [part, start] of starts.entries()) {
            const last = part === starts.length - 1
            const live = control.empty && last
            const openSegment = control.empty && !last && !finalAnswerStarted
            let limit = last ? end : (starts[part + 1] ?? end) - 1
            let answerOutside = false
            if (last && answer) {
                for (let i = limit - 1; i >= start; i--) {
                    if (rows[i]?.nodeKey !== answer || rows[i]?.kind !== "assistant-step") continue
                    // 运行中的阶段正文后面还能接着工具行；只有它确实是最后一段可见内容时，
                    // 才当作最终正文提前移出。随后工具行到来会触发重排，把它收回过程段。
                    if (live && rows.slice(i + 1, limit).some(row => !row.onlyThinking)) break
                    limit = i
                    answerOutside = live
                    break
                }
            }
            const hasVisibleProcess = rows.slice(start, limit).some(row => !row.onlyThinking)
            if ((!live || answerOutside) && !hasVisibleProcess) continue
            sections.push({
                control: index, start, end: limit, live, info,
                ...(answerOutside ? {answerOutside: true} : {}),
                ...(openSegment ? {openSegment: true} : {}),
            })
        }
        index = end - 1
    }
    return sections
}
