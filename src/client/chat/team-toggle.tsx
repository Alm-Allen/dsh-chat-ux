import {useId, useState} from "react"
import {HoverCard, IconInfoOutlineRegular, Switch} from "@deepseek-ai/dsh-client-ui-primitives"
import {followNativeEntry, type NativeSlots} from "./native-entry"

export function installTeamToggle(slots: NativeSlots): void {
    const name = "conversation.input.model.options"
    followNativeEntry(slots, name, "conversation.input.model.pane", "agent-team", entry => {
        if (!entry.inject || entry.locale !== "agent-team") return
        // 沿用原生二级页按会话绑定的写入和确认操作，插件不持有另一份团队状态。
        return slots.register({name, id: "agent-team", priority: -1, locale: entry.locale, inject: entry.inject}, TeamToggle)
    })
}

interface TeamProps {
    sessionId: string
    locked: boolean
    useSession(select: (session: {subagent: unknown}) => boolean): boolean
    useSessions(select: (sessions: {byId: Record<string, {origin: string} | undefined>}) => boolean): boolean
    useProjection(key: "agentTeam"): {enabled: boolean} | undefined
    useProjection(key: "modelSelection"): {lastUsed: unknown} | undefined
    selectTeamMode(enabled: boolean): Promise<string | null>
    requestDisableConfirmation(): void
    dismiss(): void
    reportFailure(message: string): void
    t(key: string, params?: {message: string}): string
}

function TeamToggle(props: TeamProps) {
    const child = props.useSession(session => session.subagent !== null)
    const listedChild = props.useSessions(state => state.byId[props.sessionId]?.origin === "subagent")
    if (child || listedChild) return null
    return <RootToggle key={props.sessionId} {...props}/>
}

function RootToggle({useProjection, locked, dismiss, selectTeamMode, requestDisableConfirmation, reportFailure, t}: TeamProps) {
    const mode = useProjection("agentTeam")
    const selection = useProjection("modelSelection")
    const [pending, setPending] = useState(false)
    const description = useId()
    if (!mode) return null
    const disabled = locked || pending || !selection
    const select = async (enabled: boolean) => {
        if (disabled) return
        if (!enabled && selection.lastUsed !== null) {
            dismiss()
            requestDisableConfirmation()
            return
        }
        setPending(true)
        try {
            // RC.1 起 selectTeamMode 也会把选择写成新根 Session 的默认值；保存默认值失败时它返回的是
            // 已本地化的提示，不再包进 mode.failed
            const warning = await selectTeamMode(enabled)
            if (warning !== null) reportFailure(warning)
        } catch (error) {
            reportFailure(t("mode.failed", {message: error instanceof Error ? error.message : String(error)}))
        } finally {
            setPending(false)
        }
    }
    return <div data-ux-team="" aria-disabled={disabled} onClick={event => {
        if (!(event.target as Element).closest("button, [data-ux-team-info]")) void select(!mode.enabled)
    }}>
        <span>{t("command.title")}</span>
        <span data-ux-team-info="">
            <HoverCard surface="theme" anchor={<IconInfoOutlineRegular size={13}/>} content={t("mode.description")}/>
        </span>
        <span id={description} hidden>{t("mode.description")}</span>
        <Switch label={t("mode.label")} describedBy={description} checked={mode.enabled} disabled={disabled} onChange={select}/>
    </div>
}

export const TEAM_CSS = `
[data-ux-team] {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 8px;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
  border-radius: var(--dsw-radius-md, 6px);
  cursor: pointer;
}
[data-ux-team] > span:first-child { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
[data-ux-team] > button { margin-inline-start: auto; flex: none; }
[data-ux-team-info] { color: var(--dsw-alias-label-tertiary); cursor: help; line-height: 0; }
[data-ux-team][aria-disabled=true] { cursor: default; opacity: .6; }
[data-ux-team][aria-disabled=false]:is(:hover, :focus-within) { background: var(--dsw-alias-interactive-bg-hover, #8882); }
`
