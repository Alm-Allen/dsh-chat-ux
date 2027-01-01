import assert from "node:assert/strict"
import test from "node:test"
import {isComposerSubmitButton, isComposerSubmitEnter} from "../src/client/chat/send-flight/submit-gesture.ts"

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
