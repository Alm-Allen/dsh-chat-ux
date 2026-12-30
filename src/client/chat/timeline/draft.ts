export interface DraftSession {
    blank: boolean
    running: boolean
    awaitingFirstTurn: boolean
    inbox: {hasUnsettled: boolean}
}

// 与原生任务栏一致：首轮开始前，收件箱里仍可能有尚未结算的输入
export function canRemoveDraft(session: DraftSession): boolean {
    return session.blank && !session.running && !session.awaitingFirstTurn && !session.inbox.hasUnsettled
}
