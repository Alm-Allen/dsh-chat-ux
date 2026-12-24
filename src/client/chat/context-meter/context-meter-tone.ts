/**
 * 上下文占用的六档色标，按上下文占用量（token）取色
 *
 * 25K 绿、28.3K 浅绿、31.7K 黄、35K 橙黄、40K 橙红、45K 红；低于 25K 一律绿，45K 及以后一律红。
 * 其中 25K~35K 是绿到橙黄的渐变，35K~45K 是橙黄到红的渐变。六档与 context-meter-styles.ts 一一对应。
 * 早期 GPT Astra 的专属色标已并入同一套 25K~45K 色阶，所有模型同口径。
 */
export const CONTEXT_STOPS = [25_000, 28_333, 31_667, 35_000, 40_000, 45_000] as const

// 保留旧导出名给调用方兼容；模型专属色标现在与通用色标相同
export const GPT_ASTRA_CONTEXT_STOPS = CONTEXT_STOPS

export function contextStopsForModel(modelName: string | null | undefined): readonly number[] {
    if (modelName != null && /gpt.*?astra/i.test(modelName)) return GPT_ASTRA_CONTEXT_STOPS
    return CONTEXT_STOPS
}