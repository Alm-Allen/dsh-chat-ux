/**
 * 上下文占用的两套六档色标，按上下文占用量（token）取色
 *
 * 200K 绿、240K 浅绿、280K 黄、320K 橙黄、360K 橙红、400K 红；低于 200K 一律绿，400K 及以后一律红。
 * 与 context-meter-styles.ts 的六段一一对应，不受模型上下文窗口大小影响。
 */
export const CONTEXT_STOPS = [200_000, 240_000, 280_000, 320_000, 360_000, 400_000] as const

/**
 * GPT Astra 系列的专属色标：150K 绿、162.5K 浅绿、175K 黄、187.5K 橙黄、200K 橙红、272K 红
 *
 * 150K 到 200K 把整套绿到橙红的过渡铺开，200K 到 272K 从橙红收束到红；低于 150K 一律绿。
 */
export const GPT_ASTRA_CONTEXT_STOPS = [150_000, 162_500, 175_000, 187_500, 200_000, 272_000] as const

export function contextStopsForModel(modelName: string | null | undefined): readonly number[] {
    if (modelName != null && /gpt.*?astra/i.test(modelName)) return GPT_ASTRA_CONTEXT_STOPS
    return CONTEXT_STOPS
}
