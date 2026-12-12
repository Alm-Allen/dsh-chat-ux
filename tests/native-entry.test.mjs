import assert from "node:assert/strict"
import test from "node:test"
import {followNativeEntry} from "../src/client/chat/native-entry.ts"

for (const early of [true, false]) {
    test(`原生插件${early ? "先" : "后"}加载时，替换和卸载都只保留当前入口`, () => {
        const original = {options: {key: "agent-team"}}
        const replacement = {options: {key: "agent-team"}}
        const unrelated = {options: {key: "other"}}
        const mounted = []
        let entries = early ? [original] : []
        let listener
        let dispose
        const slots = {
            inject(name, setup) {
                assert.equal(name, "conversation.input.model.options")
                dispose = setup()
            },
            entriesOfSlot(name) {
                assert.equal(name, "conversation.input.model.pane")
                return entries
            },
            subscribe(name, notify) {
                assert.equal(name, "conversation.input.model.pane")
                listener = notify
                return () => { listener = undefined }
            },
        }
        followNativeEntry(slots, "conversation.input.model.options", "conversation.input.model.pane", "agent-team", entry => {
            assert.equal(mounted.length, 0)
            mounted.push(entry)
            return () => assert.equal(mounted.pop(), entry)
        })
        assert.equal(mounted.length, early ? 1 : 0)
        entries = [unrelated, original]
        listener()
        assert.equal(mounted[0], original)
        entries = [replacement]
        listener()
        assert.equal(mounted[0], replacement)
        entries = [unrelated]
        listener()
        assert.equal(mounted.length, 0)
        entries = [original]
        listener()
        dispose()
        assert.equal(listener, undefined)
        assert.equal(mounted.length, 0)
    })
}
