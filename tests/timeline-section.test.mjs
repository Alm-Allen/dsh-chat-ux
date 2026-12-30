import assert from "node:assert/strict"
import test from "node:test"
import {canRemoveDraft} from "../src/client/chat/timeline/draft.ts"

const draft = {blank: true, running: false, awaitingFirstTurn: false, inbox: {hasUnsettled: false}}

test("输入还在收件箱等待结算时，即使会话仍为空也不允许移除草稿", () => {
    assert.equal(canRemoveDraft({...draft, inbox: {hasUnsettled: true}}), false)
    assert.equal(canRemoveDraft(draft), true)
})

test("已有内容、运行中或等待首轮的会话不是可移除的草稿", () => {
    assert.equal(canRemoveDraft({...draft, blank: false}), false)
    assert.equal(canRemoveDraft({...draft, running: true}), false)
    assert.equal(canRemoveDraft({...draft, awaitingFirstTurn: true}), false)
})
