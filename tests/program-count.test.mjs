import assert from "node:assert/strict"
import test from "node:test"
import {PROGRAM_COUNT_DARK_COLOR, PROGRAM_COUNT_LIGHT_COLOR} from "../src/client/chat/program-count/program-count-colors.ts"
import {PROGRAM_COUNT_PATTERN} from "../src/client/chat/program-count/program-count-text.ts"

test("程序行数量只认 × 加一至六位数字", () => {
    for (const text of ["×2", "×33", "×2048"]) assert.equal(PROGRAM_COUNT_PATTERN.test(text), true)
    for (const text of ["×", "x3", "×3.1", "3", "× 3"]) assert.equal(PROGRAM_COUNT_PATTERN.test(text), false)
})

test("程序行数量颜色按浅色与深色分开", () => {
    assert.equal(PROGRAM_COUNT_LIGHT_COLOR, "#1E40AF")
    assert.equal(PROGRAM_COUNT_DARK_COLOR, "#5686FE")
})
