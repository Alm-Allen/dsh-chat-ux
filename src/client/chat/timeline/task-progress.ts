export interface TimelineTask {
    id: string
    parent: string | null
    title: string
    status: "pending" | "active" | "blocked" | "paused" | "done" | "retired"
    timeShare: number
    done: readonly [number, number]
    note: string
    details: string
    updatedAt: number
}

export interface ProgressBranch {
    task: TimelineTask
    children: ProgressBranch[]
    status: Exclude<TimelineTask["status"], "retired">
    progress: number
    blocked: boolean
}

// 与 dsh 时间线的 measureAll 一致，父任务只决定同级权重，完成度由子任务决定
export function measureTasks(tasks: readonly TimelineTask[]) {
    const groups = new Map<string | null, TimelineTask[]>()
    let latest: TimelineTask | undefined
    for (const task of tasks) {
        if (task.status === "retired") continue
        const siblings = groups.get(task.parent) ?? []
        siblings.push(task)
        groups.set(task.parent, siblings)
        if (task.note.trim() && (!latest || task.updatedAt >= latest.updatedAt)) latest = task
    }

    const blockers: TimelineTask[] = []
    function measureGroup(parent: string | null) {
        const parts = {done: 0, active: 0, pending: 0, blocked: 0}
        const siblings = groups.get(parent) ?? []
        const largest = Math.max(...siblings.map(task => task.timeShare))
        const total = siblings.reduce((sum, task) => sum + task.timeShare / largest, 0)
        const children: ProgressBranch[] = []
        let weighted = 0
        for (const task of siblings) {
            if (task.status === "retired") continue
            const weight = task.timeShare / largest
            const fraction = weight / total
            if (groups.has(task.id)) {
                const group = measureGroup(task.id)
                children.push({task, ...group})
                weighted += weight * group.progress
                for (const part of remainingParts) parts[part] += fraction * group.parts[part]
                continue
            }
            const progress = task.status === "done" ? 1 : task.done[0] / task.done[1]
            const blocked = task.status === "blocked"
            if (blocked) blockers.push(task)
            children.push({task, children: [], status: task.status, progress, blocked})
            weighted += weight * progress
            const remainder = task.status === "active" || task.status === "blocked" ? task.status : "pending"
            parts[remainder] += fraction * (1 - progress)
        }
        const status = statusOrder.find(status => children.some(child => child.status === status)) ?? "pending"
        // 未完成的分组即使四舍五入也要留出最后 0.01%
        const progress = status === "done" ? 1 : Math.min(0.9999, weighted / total)
        parts.done = progress
        const rest = parts.active + parts.pending + parts.blocked
        if (rest > 0) {
            for (const part of remainingParts) parts[part] = parts[part] / rest * (1 - progress)
        }
        if (rest === 0) parts[status === "active" || status === "blocked" ? status : "pending"] = 1 - progress
        return {children, status, progress, parts, blocked: children.some(child => child.blocked)}
    }

    if (!groups.has(null)) return null
    return {...measureGroup(null), blockers, latest}
}

const statusOrder = ["active", "blocked", "paused", "pending", "done"] as const
const remainingParts = ["active", "pending", "blocked"] as const
