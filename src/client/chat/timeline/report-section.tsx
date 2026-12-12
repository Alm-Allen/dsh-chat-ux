import {useMemo} from "react"
import {HoverCard, HoverCardGroup, IconRightUpOutlineRegular} from "@deepseek-ai/dsh-client-ui-primitives"
import {followNativeEntry, type NativeSlots} from "../native-entry"

export function installReportSection(slots: NativeSlots, sidebar: () => TimelineSidebar | undefined, language: () => string): void {
    const name = "conversation.session.panel.section"
    followNativeEntry(slots, name, "sidebar.right.pane.tab", "@deepseek-ai/dsh-timeline", entry => {
        if (!entry.store || entry.locale !== "timeline") return
        // 与原生时间线共用同一会话的视图状态，直接定位报告，不依赖时间轴是否已渲染该时间段。
        return slots.register({
            name, id: "chat-ux-reports", order: 160, store: entry.store, locale: entry.locale,
            label: () => language().startsWith("zh") ? "进展报告" : "Progress reports",
        }, function ReportSection({sessionId, useProjection, useStore, actions, t}: ReportProps) {
            const source = useProjection("timeline")?.reports
            const tasks = useStore(state => state.details.tasks)
            const reports = useMemo(() => source?.filter(report => report.source === "model")
                .sort((a, b) => b.end - a.end || a.level - b.level), [source])
            const locale = language()
            const format = useMemo(() => new Intl.DateTimeFormat(locale, {
                month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
            }), [locale])
            if (!reports?.length) return null
            return <div data-ux-reports="" key={sessionId}>
                <HoverCardGroup>
                    {reports.map(report => {
                        const range = format.formatRange(report.start, report.end)
                        const summary = report.summary
                        return <HoverCard key={report.id} side="start" surface="theme" grouped openDelayMs={280}
                            anchor={<button type="button" data-ux-report="" onClick={() => {
                                const controller = sidebar()
                                if (!controller) return
                                actions.update({
                                    tab: "timeline",
                                    details: {tasks, timeline: [{target: {kind: "report", report: report.id}, scrollTop: 0}]},
                                })
                                controller.openTabIn(sessionId, "timeline")
                            }}>
                                <span data-ux-range=""><time>{range}</time><IconRightUpOutlineRegular size={14}/></span>
                                <span data-ux-summary="">{summary.progress[0]}</span>
                                <span data-ux-counts="">
                                    {report.level > 0 && <span>{t("level")} {report.level + 1}</span>}
                                    {summary.uncertainties.length > 0 && <span>{t("uncertainties")} {summary.uncertainties.length}</span>}
                                    {summary.userActions.length > 0 && <b>{t("userActions")} {summary.userActions.length}</b>}
                                </span>
                            </button>}
                            content={<ReportPreview report={report} range={range} t={t}/>}/>
                    })}
                </HoverCardGroup>
            </div>
        })
    })
}

export interface TimelineSidebar {
    openTabIn(sessionId: string, kind: "timeline"): void
}

interface Report {
    id: string
    level: number
    start: number
    end: number
    source: "model" | "no-activity"
    summary: Record<"progress" | "uncertainties" | "userActions", readonly string[]>
}

interface ReportProps {
    sessionId: string
    useProjection(key: "timeline"): {reports: readonly Report[]} | undefined
    useStore(select: (state: {details: {tasks: readonly unknown[]}}) => readonly unknown[]): readonly unknown[]
    actions: {
        update(patch: {
            tab: "timeline"
            details: {tasks: readonly unknown[], timeline: {target: {kind: "report", report: string}, scrollTop: number}[]}
        }): void
    }
    t(key: string): string
}

function ReportPreview({report, range, t}: {report: Report, range: string, t: ReportProps["t"]}) {
    return <div data-ux-report-preview="">
        <time>{range} · {t("level")} {report.level + 1}</time>
        {groups.map(group => {
            const lines = report.summary[group]
            if (!lines.length) return null
            return <div key={group}>
                <strong>{t(group === "progress" ? "reportProgress" : group)}</strong>
                <ul>{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
            </div>
        })}
    </div>
}

const groups = ["progress", "uncertainties", "userActions"] as const
