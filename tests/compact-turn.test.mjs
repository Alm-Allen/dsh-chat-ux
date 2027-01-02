import assert from "node:assert/strict"
import test from "node:test"
import {planTurnSections} from "../src/client/chat/compact/turn-plan.ts"

function row(kind, nodeKey = kind, turn = "1") {
    return {kind, nodeKey, turn, empty: false, process: false, groupKey: kind === "group" ? nodeKey : ""}
}

const control = row("turn-process")
const running = {...control, empty: true}
const progress = row("assistant-step", "progress")
const tools = row("group", "tools")
const answer = row("assistant-step", "answer")
const steering = row("steering", "steer")
const info = {startTime: 500, answerKey: "answer"}

function sections(rows, read = () => info) {
    return planTurnSections(rows, read).map(({control, start, end, live, info, openSegment}) => ({
        control, live, startTime: info.startTime, items: rows.slice(start, end).map(item => item.nodeKey),
        ...(openSegment ? {openSegment: true} : {}),
    }))
}

test("运行正文与多组工具只占一个滚动段，排队回显和待接收消息留在组外", () => {
    const rows = [row("user"), running, tools, progress, row("group", "next"), answer]
    const expected = [{control: 1, live: true, startTime: 500, items: ["tools", "progress", "next"]}]
    assert.deepEqual(sections(rows), expected)
    assert.deepEqual(sections([...rows, row("admitting", "echo", ""), row("running"), row("pending", "p", "")]), expected)
    assert.deepEqual(sections([running]), [{control: 0, live: true, startTime: 500, items: []}])
})

test("真实插话保留在外面，旧段可回看，同批多条只开一个新段且沿用时钟", () => {
    const before = [row("user"), running, tools, progress, steering, row("steering", "more")]
    const old = {control: 1, live: false, startTime: 500, items: ["tools", "progress"], openSegment: true}
    const next = {control: 1, live: true, startTime: 500, items: []}
    assert.deepEqual(sections(before), [old, next])
    assert.deepEqual(sections([...before, row("group", "work"), answer]), [
        old,
        {...next, items: ["work"]},
    ])
    const closed = [...before, row("group", "work"), answer, row("turn-tail")]
    closed[1] = control
    assert.deepEqual(sections(closed), [
        {control: 1, live: false, startTime: 500, items: ["tools", "progress"]},
        {...next, live: false, items: ["work"]},
    ])
})

test("末段正文流式展示时保留活动容器，工具到达时复用原段", () => {
    const streaming = () => ({startTime: 500})
    const phaseAnswer = row("assistant-step", "answer")
    assert.deepEqual(sections([running, tools, phaseAnswer], streaming), [
        {control: 0, live: true, startTime: 500, items: ["tools"]},
    ])
    const live = {control: 0, live: true, startTime: 500, items: []}
    assert.deepEqual(sections([running, phaseAnswer], streaming), [live])
    assert.deepEqual(sections([running, phaseAnswer, row("group", "tools")], streaming), [
        {control: 0, live: true, startTime: 500, items: ["answer", "tools"]},
    ])
    const hiddenOnly = {...tools, onlyThinking: true}
    assert.deepEqual(sections([running, hiddenOnly, phaseAnswer], streaming), [{...live, items: ["tools"]}])
    const later = {...hiddenOnly, groupKey: "later"}
    const [section] = planTurnSections([running, tools, phaseAnswer, later], streaming)
    assert.equal(section.end, 2)
    assert.equal(section.activityKey, "later")
})

test("最终正文和轮尾不进历史过程；手动答复断段，不产生空历史段", () => {
    assert.deepEqual(sections([control, answer, row("turn-tail")]), [])
    const thought = {...tools, onlyThinking: true}
    assert.deepEqual(sections([control, thought, answer]), [])
    assert.deepEqual(sections([running, thought]), [{control: 0, live: true, startTime: 500, items: ["tools"]}])
    assert.deepEqual(sections([running, thought, row("user"), tools]), [
        {control: 0, live: true, startTime: 500, items: ["tools"]},
    ])
    assert.deepEqual(sections([control, progress, tools, row("question-reply"), answer, row("turn-tail")]), [
        {control: 0, live: false, startTime: 500, items: ["progress", "tools"]},
    ])
    assert.deepEqual(sections([control, tools, progress], () => ({}))[0].items, ["tools"])
    assert.deepEqual(sections([control, tools, progress], () => ({answerKey: null}))[0].items, ["tools", "progress"])
})

test("按轮次隔离，旧轮尾、异常信息和新输入不并入工具组", () => {
    const rows = [control, tools, progress, row("turn-error"), row("user", "ask", "2"),
        {...running, turn: "2"}, {...tools, turn: "2"}, row("assistant-step", "third", "3")]
    assert.deepEqual(sections(rows, owner => ({startTime: Number(owner.turn), answerKey: null})), [
        {control: 0, live: false, startTime: 1, items: ["tools", "progress"]},
        {control: 5, live: true, startTime: 2, items: ["tools"]},
    ])
})
