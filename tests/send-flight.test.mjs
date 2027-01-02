import assert from "node:assert/strict"
import test from "node:test"
import {isComposerSubmitButton, isComposerSubmitEnter} from "../src/client/chat/send-flight/submit-gesture.ts"
import {FLIGHT_MS, mountSlab, morphProgress, riseProgress, timeAtRise} from "../src/client/chat/send-flight/send-morph.ts"

test("单行短消息直接起飞，不挂离屏排字探针，形变结束后只有位移继续采样", t => {
    const animations = []
    const element = () => ({
        style: {setProperty() {}},
        setAttribute() {},
        appendChild(child) { this.firstElementChild ??= child },
        animate(frames, options) {
            animations.push({frames, options})
            return {currentTime: 0, finished: Promise.resolve()}
        },
    })
    const body = element()
    globalThis.document = {body, createElement: element}
    globalThis.getComputedStyle = () => ({
        paddingLeft: "16px", paddingRight: "16px", paddingTop: "10px", paddingBottom: "10px",
        lineHeight: "22px", borderTopLeftRadius: "16px", getPropertyValue: () => "",
    })
    t.after(() => {
        delete globalThis.document
        delete globalThis.getComputedStyle
    })
    const box = {left: 0, top: 400, width: 600, height: 100}
    const text = {left: 14, right: 14, top: 14, lineHeight: 24}
    const draft = mountSlab({box, text, radius: 18, border: "", shadow: ""}, box)
    const bubble = {clientLeft: 0, clientTop: 0, childNodes: []}
    const morph = draft.launch(bubble, {left: 500, top: 50, width: 100, height: 42})
    assert.equal(morph.progress(), 0)
    const [travel, ...shape] = animations
    assert.equal(travel.options.duration, FLIGHT_MS)
    assert.equal(travel.frames.at(-1).offset, 1)
    assert.ok(shape.length > 0)
    for (const {frames} of shape) {
        assert.equal(frames.at(-2).offset, 0.45)
        assert.equal(frames.at(-1).offset, 1)
    }
})

test("原版弧线先横向收拢再上升，横移结束时仍保留纵向行程", () => {
    assert.equal(FLIGHT_MS, 350)
    assert.equal(morphProgress(0), 0)
    assert.equal(riseProgress(0.15), 0)
    assert.ok(morphProgress(0.15) > 0.67 && morphProgress(0.15) < 0.7)
    assert.ok(riseProgress(0.2) > 0 && riseProgress(0.2) < 0.1)
    assert.equal(morphProgress(0.45), 1)
    assert.ok(riseProgress(0.45) > 0.65 && riseProgress(0.45) < 0.9)
    assert.ok(Math.abs(riseProgress(timeAtRise(0.5)) - 0.5) < 0.00001)
    assert.ok(Math.abs(riseProgress(1) - 1) < 0.005)
})

const key = (overrides = {}) => ({
    key: "Enter",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
    ...overrides,
})

test("展开态普通 Enter 换行、Ctrl/Cmd+Enter 发送，收起态两种 Enter 都发送", () => {
    assert.equal(isComposerSubmitEnter(key(), false), true)
    assert.equal(isComposerSubmitEnter(key(), true), false)
    assert.equal(isComposerSubmitEnter(key({ctrlKey: true}), false), true)
    assert.equal(isComposerSubmitEnter(key({ctrlKey: true}), true), true)
    assert.equal(isComposerSubmitEnter(key({metaKey: true}), false), true)
    assert.equal(isComposerSubmitEnter(key({metaKey: true}), true), true)
    assert.equal(isComposerSubmitEnter(key({key: "a"}), false), false)
})

test("IME、长按重复和不能提交的修饰键组合不触发发送候选", () => {
    assert.equal(isComposerSubmitEnter(key({isComposing: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({keyCode: 229}), false), false)
    assert.equal(isComposerSubmitEnter(key({repeat: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({altKey: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({shiftKey: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({ctrlKey: true, metaKey: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({ctrlKey: true, shiftKey: true}), false), false)
    assert.equal(isComposerSubmitEnter(key({getModifierState: name => name === "AltGraph"}), false), false)
})

const button = (attributes, disabled = false) => ({
    disabled,
    getAttribute(name) { return attributes[name] ?? null },
})

test("只把带 aria-busy 的可用主发送按钮当提交候选，展开按钮不抓快照", () => {
    assert.equal(isComposerSubmitButton(button({"aria-busy": "false"})), true)
    assert.equal(isComposerSubmitButton(button({"aria-busy": "false"}, true)), false)
    assert.equal(isComposerSubmitButton(button({"aria-controls": "draft", "aria-expanded": "false"})), false)
    assert.equal(isComposerSubmitButton(button({"aria-haspopup": "listbox", "aria-expanded": "false"})), false)
    assert.equal(isComposerSubmitButton(null), false)
})
