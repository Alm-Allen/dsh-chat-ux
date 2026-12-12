/** DSH 底栏按已结束步骤累计解码时间和输出量，第一步结束前可能没有读数 */
export function exceedsFadeSpeed(stats: SessionSpeed | undefined): boolean {
    if (stats === undefined || !(stats.decodeMs > 0)) return false
    return stats.decodeTokens * 1000 > MAX_FADE_TPS * stats.decodeMs
}

export interface SessionSpeed {
    decodeTokens: number
    decodeMs: number
}

const MAX_FADE_TPS = 170
