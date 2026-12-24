import assert from "node:assert/strict"
import test from "node:test"
import {CONTEXT_STOPS, GPT_ASTRA_CONTEXT_STOPS, contextStopsForModel} from "../src/client/chat/context-meter/context-meter-tone.ts"
import {rampPosition} from "../src/client/chat/ramp.ts"

test("上下文占用色阶按 token 绝对量分段：25K 起步，45K 封顶", () => {
    assert.deepEqual([...CONTEXT_STOPS], [25_000, 28_333, 31_667, 35_000, 40_000, 45_000])
    assert.deepEqual(rampPosition(24_999, CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(25_000, CONTEXT_STOPS), {span: "0", mix: "0%"})
    assert.deepEqual(rampPosition(30_000, CONTEXT_STOPS), {span: "1", mix: "50%"})
    assert.deepEqual(rampPosition(35_000, CONTEXT_STOPS), {span: "3", mix: "0%"})
    assert.deepEqual(rampPosition(40_000, CONTEXT_STOPS), {span: "4", mix: "0%"})
    assert.deepEqual(rampPosition(45_000, CONTEXT_STOPS), {span: "high", mix: "0%"})
})

test("25K~35K 是绿到橙黄，35K~45K 是橙黄到红", () => {
    // 25K 之前全绿；25K 到 35K 内一直落在色阶前半；35K 起进入后半；45K 起全红
    assert.equal(rampPosition(24_000, CONTEXT_STOPS).span, "low")
    assert.equal(rampPosition(25_000, CONTEXT_STOPS).span, "0")
    assert.equal(rampPosition(34_999, CONTEXT_STOPS).span, "2")
    assert.equal(rampPosition(35_000, CONTEXT_STOPS).span, "3")
    assert.equal(rampPosition(44_999, CONTEXT_STOPS).span, "4")
    assert.equal(rampPosition(45_000, CONTEXT_STOPS).span, "high")
})

test("旧百分比读数不再决定上下文占用的颜色", () => {
    assert.equal(rampPosition(60, CONTEXT_STOPS).span, "low")
    assert.equal(rampPosition(600_000, CONTEXT_STOPS).span, "high")
})

test("GPT Astra 与其他模型共用新色阶", () => {
    for (const modelName of ["gpt-6-astra", "GPT-6.3 Astra", "gpt-7-preview-astra"]) {
        assert.equal(contextStopsForModel(modelName), CONTEXT_STOPS)
    }
    for (const modelName of ["gpt-6", "astra-gpt", "deepseek-v4-flash", ""]) {
        assert.equal(contextStopsForModel(modelName), CONTEXT_STOPS)
    }
    assert.equal(contextStopsForModel(undefined), CONTEXT_STOPS)
    assert.equal(GPT_ASTRA_CONTEXT_STOPS, CONTEXT_STOPS)
})

test("GPT Astra 专属色阶并入后仍按 25K~45K 分段", () => {
    assert.deepEqual([...GPT_ASTRA_CONTEXT_STOPS], [...CONTEXT_STOPS])
    assert.deepEqual(rampPosition(24_999, GPT_ASTRA_CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(35_000, GPT_ASTRA_CONTEXT_STOPS), {span: "3", mix: "0%"})
    assert.deepEqual(rampPosition(45_000, GPT_ASTRA_CONTEXT_STOPS), {span: "high", mix: "0%"})
})
