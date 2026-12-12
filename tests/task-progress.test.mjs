import assert from "node:assert/strict"
import test from "node:test"
import {measureTasks} from "../src/client/chat/timeline/task-progress.ts"

const task = {id: "root", parent: null, status: "pending", timeShare: 1, done: [0, 1], note: "", updatedAt: 0}

test("空树和仅有撤销任务的树不占分栏", () => {
    assert.equal(measureTasks([]), null)
    assert.equal(measureTasks([{...task, status: "retired"}]), null)
})

test("拆分任务时保留父权重，进行中和阻塞可同时出现", () => {
    const summary = measureTasks([
        {...task, id: "first", timeShare: 3, status: "done"},
        task,
        {...task, id: "a", parent: "root", status: "active", done: [1, 2], note: "正在验证", updatedAt: 3},
        {...task, id: "b", parent: "root", status: "blocked", note: "依赖缺失", updatedAt: 1},
        {...task, id: "c", parent: "root", status: "retired", note: "已撤销", updatedAt: 4},
    ])
    assert.equal(summary.progress, 0.8125)
    assert.equal(summary.status, "active")
    assert.deepEqual(summary.parts, {done: 0.8125, active: 0.0625, blocked: 0.125, pending: 0})
    assert.equal(summary.children[1].blocked, true)
    assert.equal(summary.blockers[0].id, "b")
    assert.equal(summary.latest.id, "a")
})

test("暂停时即便步数达到目标也不提前报完成", () => {
    const paused = measureTasks([{...task, status: "paused", done: [1, 1]}])
    assert.equal(paused.progress, 0.9999)
    assert.equal(paused.parts.pending, 1 - paused.progress)
    assert.equal(measureTasks([{...task, status: "done"}]).progress, 1)
})
