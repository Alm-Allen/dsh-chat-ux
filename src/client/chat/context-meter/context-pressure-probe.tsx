/**
 * 把会话的 contextPressure 投影送到上下文占用饼
 *
 * dsh 的 ContextMeter 是 InputBar 直接渲染的，不是可接管的座位，拿不到它内部的 useProjection。
 * 这里在同一个 composer dock 上注册一枚不显示的会话座位，读同一份投影，把用于显示的 usedTokens
 * 写进隐藏节点的 data 属性；同一枚座位还读 modelSelection 的模型 id，一并交给饼选专属色阶。
 */
import type {ReactElement} from "react"
import type {NativeSlots} from "../native-entry"

export const CONTEXT_PRESSURE_STAT_ID = "dsh-chat-ux-context-pressure"
export const CONTEXT_TOKENS_ATTRIBUTE = "data-dsh-chat-ux-context-tokens"
export const CONTEXT_MODEL_ATTRIBUTE = "data-dsh-chat-ux-context-model"

interface ContextPressureProjection {
    pressureTokens?: number
    projectedTokens?: number
    contextWindow?: number
}

interface ModelSelectionProjection {
    readonly lastUsed: {readonly model: string} | null
    readonly next: {readonly model: string} | null
}

interface ContextPressureProbeProps {
    useProjection: {
        (key: "contextPressure"): ContextPressureProjection | undefined
        (key: "modelSelection"): ModelSelectionProjection | undefined
    }
}

export function ContextPressureProbe({useProjection}: ContextPressureProbeProps): ReactElement | null {
    const pressure = useProjection("contextPressure")
    const selection = useProjection("modelSelection")
    // 与 dsh 的 contextOccupancy 同口径：投影后的下一请求量优先，没有时用最近一次提供方读数
    const usedTokens = pressure?.projectedTokens ?? pressure?.pressureTokens
    if (usedTokens === undefined || pressure?.contextWindow === undefined) return null
    const modelName = selection?.next?.model ?? selection?.lastUsed?.model ?? ""
    return (
        <span
            hidden
            data-composer-stat={CONTEXT_PRESSURE_STAT_ID}
            {...{[CONTEXT_TOKENS_ATTRIBUTE]: String(usedTokens), [CONTEXT_MODEL_ATTRIBUTE]: modelName}}
        />
    )
}

export function installContextPressureProbe(slots: NativeSlots): void {
    slots.inject("conversation.composer.dock", () =>
        slots.register({
            name: "conversation.composer.dock",
            id: CONTEXT_PRESSURE_STAT_ID,
            order: 0,
        }, ContextPressureProbe))
}
