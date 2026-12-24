/**
 * 上下文占用的六档色标，按上下文占用量（token）取色
 *
 * 250K 绿、283.3K 浅绿、316.7K 黄、350K 橙黄、400K 橙红、450K 红；低于 250K 一律绿，450K 及以后一律红。
 * 其中 250K~350K 是绿到橙黄的渐变，350K~450K 是橙黄到红的渐变。六档与 context-meter-styles.ts 一一对应。
 * 早期 GPT Astra 的专属色标已并入同一套 250K~450K 色阶，所有模型同口径。
 */
export const CONTEXT_STOPS = [250_000, 283_333, 316_667, 350_000, 400_000, 450_000] as const

// 保留旧导出名给调用方兼容；模型专属色标现在与通用色标相同
export const GPT_ASTRA_CONTEXT_STOPS = CONTEXT_STOPS

export function contextStopsForModel(modelName: string | null | undefined): readonly number[] {
    if (modelName != null && /gpt.*?astra/i.test(modelName)) return GPT_ASTRA_CONTEXT_STOPS
    return CONTEXT_STOPS
}