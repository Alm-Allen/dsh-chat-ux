import {useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore} from "react"
import {
    IconCheckCircleOutlineMedium, IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, StateDot,
    IconCloseOutlineRegular, IconPauseOutlineRegular, IconRightUpOutlineRegular, IconWarningTriangleOutlineRegular,
} from "@deepseek-ai/dsh-client-ui-primitives"
import type {ReactElement} from "react"
import type {LocaleLike} from "../../settings/settings-scope"
import type {ConfigFormsReader} from "../cache-hit/cache-hit-pill"
import type {SlotsService} from "../file-mutation/file-mutation-row"
import {measureTasks, type ProgressBranch, type TimelineTask} from "./task-progress"

export function installTimelineSection(slots: SlotsService, forms: ConfigFormsReader, locale: () => LocaleLike | undefined): void {
    const name = "conversation.session.panel.section"
    slots.inject(name, () => {
        const chinese = () => (locale()?.getSnapshot().active ?? navigator.language).startsWith("zh")
        const settings = forms.get<{progressDecimals?: number, segmentedProgress?: boolean}>("timeline-experimental")
        const subscribe = (notify: () => void) => settings.subscribe(notify)
        const read = () => settings.getSnapshot().value
        return slots.register({
            name, id: "chat-ux-timeline", order: 150,
            label: () => chinese() ? "任务进展" : "Task progress",
        }, function TimelineSection({sessionId, useProjection, useSession}: SectionProps) {
            const view = useProjection("timeline")
            const todos = useProjection("todos")
            const tree = view?.trees.find(tree => tree.id === view.activeTreeId)
            const summary = useMemo(() => tree ? measureTasks(tree.tasks) : null, [tree])
            const draft = useSession(session => session.blank && !session.running &&
                !session.awaitingFirstTurn && session.pendingSubmissions.length === 0)
            const preferences = useSyncExternalStore(subscribe, read)
            const zh = chinese()
            const labels = zh ? chineseStatus : englishStatus
            if (!tree) {
                if (!todos?.length) return null
                const counts = {done: 0, active: 0, pending: 0}
                for (const item of todos) counts[todoStatus[item.status]]++
                return <div data-ux-timeline="" key={sessionId}>
                    <p>{todoParts.filter(part => counts[part]).map(part => labels[part] + " " + counts[part]).join(" · ")}</p>
                    <ul>{todos.map(item => {
                        const status = todoStatus[item.status]
                        const title = labels[status] + " · " + item.content
                        return <li key={item.content} title={title} aria-label={title}>
                            <TaskMark status={status}/><span>{item.content}</span>
                        </li>
                    })}</ul>
                </div>
            }

            const decimals = preferences?.progressDecimals ?? 2
            const progress = summary?.progress ?? 0
            const limit = progress < 1 ? 100 - 10 ** -decimals : 100
            const percent = Math.min(limit, progress * 100).toFixed(decimals)
            const latest = summary?.latest
            return <div data-ux-timeline="" key={JSON.stringify([sessionId, tree.id])}>
                <button type="button" data-ux-tree="" title={tree.title}
                        aria-label={(zh ? "切换任务树 " : "Toggle task tree ") + tree.title}
                        onClick={event => {
                            // 让原生进度条负责从历史树或报告页切回当前树，保留时间线自己的选择状态
                            const scroll = event.currentTarget.closest("[data-conversation-scroll]")
                            scroll?.querySelector<HTMLElement>(nativeBar)?.click()
                        }}>
                    <span>{tree.title}</span><strong>{percent}%</strong><IconRightUpOutlineRegular size={16}/>
                </button>
                <div role="progressbar" aria-label={tree.title} aria-valuenow={Number(percent)}>
                    {!summary || preferences?.segmentedProgress === false
                        ? <i data-part="done" style={{width: percent + "%"}}/>
                        : progressParts.map(part =>
                            <i key={part} data-part={part} style={{width: summary.parts[part] * 100 + "%"}}
                               title={labels[part] + " " + (summary.parts[part] * 100).toFixed(decimals) + "%"}/>)}
                </div>
                {draft && <DraftRemoval/>}
                {summary?.blockers.map(task => <p key={task.id} data-ux-blocked="" title={task.note.trim() || task.details.trim()}>
                    <b>{labels.blocked} · {task.title}</b>
                    {task.note.trim() || task.details.trim()}
                </p>)}
                {summary && <TaskList branches={summary.children} labels={labels} complete={summary.status === "done"}/>}
                {latest && summary && !summary.blockers.some(task => (task.note.trim() || task.details.trim()) === latest.note.trim()) && summary.status !== "done" &&
                    <p data-ux-latest="" title={latest.title + " · " + latest.note}>
                        <b>{zh ? "最近进展" : "Latest"}</b> {latest.note}
                    </p>}
            </div>
        })
    })
}

interface SectionProps {
    sessionId: string
    useProjection(key: "todos"): readonly {content: string, status: keyof typeof todoStatus}[] | undefined
    useProjection(key: "timeline"): {
        activeTreeId: string | null
        trees: readonly {id: string, title: string, tasks: readonly TimelineTask[]}[]
    } | undefined
    useSession(select: (session: {
        blank: boolean
        running: boolean
        awaitingFirstTurn: boolean
        pendingSubmissions: readonly unknown[]
    }) => boolean): boolean
}

const nativeBar = ':scope > [data-composer-seat] [data-slot="conversation.input.dock"] section[data-current-tree] > [data-status]'
const nativeRemove = nativeBar + ' button[aria-label]:has([data-icon="dsw-icon-close-outline-regular"])'
const chineseStatus = {active: "进行中", done: "已完成", blocked: "已阻塞", pending: "待开始", paused: "已暂停"}
const englishStatus = {active: "Active", done: "Done", blocked: "Blocked", pending: "Pending", paused: "Paused"}
const todoStatus = {completed: "done", in_progress: "active", pending: "pending"} as const
const todoParts = ["done", "active", "pending"] as const
const progressParts = [...todoParts, "blocked"] as const

function DraftRemoval(): ReactElement {
    const button = useRef<HTMLButtonElement | null>(null)
    const [label, setLabel] = useState("")
    const [disabled, setDisabled] = useState(true)
    // 原生按钮负责草稿校验、删除和清理选中态，失败时会把重试提示写进 aria-label。
    useLayoutEffect(() => {
        const scroll = button.current?.closest("[data-conversation-scroll]")
        // 输入状态就绪后才会挂载 dock，草稿期间从稳定的输入区座位等它出现。
        const seat = scroll?.querySelector(":scope > [data-composer-seat]")
        if (!scroll || !seat) return
        const sync = () => {
            const remove = scroll.querySelector<HTMLButtonElement>(nativeRemove)
            setLabel(remove?.getAttribute("aria-label") ?? "")
            setDisabled(remove?.disabled ?? true)
        }
        sync()
        const observer = new MutationObserver(sync)
        observer.observe(seat, {subtree: true, childList: true, attributeFilter: ["disabled", "aria-label"]})
        return () => observer.disconnect()
    }, [])
    return <button ref={button} type="button" data-ux-remove="" hidden={!label} disabled={disabled}
                   onClick={event => {
                       event.stopPropagation()
                       event.currentTarget.closest("[data-conversation-scroll]")?.querySelector<HTMLButtonElement>(nativeRemove)?.click()
                   }}>
        <IconCloseOutlineRegular size={16}/><span aria-live="polite">{label}</span>
    </button>
}

function TaskMark({status}: {status: ProgressBranch["status"]}): ReactElement {
    return <span aria-hidden="true" data-ux-mark={status}>
        {status === "done" && <IconCheckCircleOutlineMedium size={14}/>}
        {status === "active" && <StateDot state="ongoing" size={14}/>}
        {status === "paused" && <IconPauseOutlineRegular size={14}/>}
        {status === "blocked" && <IconWarningTriangleOutlineRegular size={14}/>}
    </span>
}

function Chevron({expanded}: {expanded: boolean}): ReactElement {
    return <span data-ux-chevron="">
        {expanded ? <IconChevronDownOutlineRegular size={14}/> : <IconChevronRightOutlineRegular size={14}/>}
    </span>
}

function TaskList({branches, labels, complete}: {
    branches: ProgressBranch[]
    labels: typeof chineseStatus
    complete: boolean
}): ReactElement {
    const [showCompleted, setShowCompleted] = useState(false)
    const completed = branches.filter(branch => branch.status === "done").length
    const fold = complete || completed > 3
    return <>
        {fold && <button type="button" data-ux-completed="" aria-expanded={showCompleted}
                             onClick={() => setShowCompleted(!showCompleted)}>
            <Chevron expanded={showCompleted}/>{labels.done} · {completed}
        </button>}
        <ul hidden={complete && !showCompleted}>
            {branches.map(branch => {
                if (fold && !showCompleted && branch.status === "done") return null
                return <TaskRow key={branch.task.id} branch={branch} labels={labels}/>
            })}
        </ul>
    </>
}

function TaskRow({branch, labels}: {branch: ProgressBranch, labels: typeof chineseStatus}): ReactElement {
    const [manual, setManual] = useState<boolean | undefined>(undefined)
    const expanded = manual ?? (branch.status === "active" || branch.blocked)
    const title = labels[branch.status] + " · " + branch.task.title
    const content = <>
        <TaskMark status={branch.status}/>
        <span>{branch.task.title}</span>
    </>
    if (!branch.children.length) return <li title={title} aria-label={title}>{content}</li>
    return <li>
        <button type="button" title={title} aria-label={title} aria-expanded={expanded}
                onClick={() => setManual(!expanded)}>
            {content}<Chevron expanded={expanded}/>
        </button>
        {expanded && <ul>
            {branch.children.map(child => <TaskRow key={child.task.id} branch={child} labels={labels}/>)}
        </ul>}
    </li>
}
