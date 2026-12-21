import assert from "node:assert/strict"
import test from "node:test"
import {CONTEXT_STOPS, GPT_ASTRA_CONTEXT_STOPS, contextStopsForModel} from "../src/client/chat/context-meter/context-meter-tone.ts"
import {rampPosition} from "../src/client/chat/ramp.ts"

test("上下文占用色阶按 token 绝对量分段", () => {
    assert.deepEqual([...CONTEXT_STOPS], [200_000, 240_000, 280_000, 320_000, 360_000, 400_000])
    assert.deepEqual(rampPosition(199_999, CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(200_000, CONTEXT_STOPS), {span: "0", mix: "0%"})
    assert.deepEqual(rampPosition(300_000, CONTEXT_STOPS), {span: "2", mix: "50%"})
    assert.deepEqual(rampPosition(400_000, CONTEXT_STOPS), {span: "high", mix: "0%"})
})

test("旧百分比读数不再决定上下文占用的颜色", () => {
    assert.equal(rampPosition(60, CONTEXT_STOPS).span, "low")
    assert.equal(rampPosition(600_000, CONTEXT_STOPS).span, "high")
})

test("模型名包含 gpt.*?astra 时选 GPT Astra 专属色阶", () => {
    for (const modelName of ["gpt-6-astra", "GPT-6.3 Astra", "gpt-7-preview-astra"]) {
        assert.equal(contextStopsForModel(modelName), GPT_ASTRA_CONTEXT_STOPS)
    }
    for (const modelName of ["gpt-6", "astra-gpt", "deepseek-v4-flash", ""]) {
        assert.equal(contextStopsForModel(modelName), CONTEXT_STOPS)
    }
    assert.equal(contextStopsForModel(undefined), CONTEXT_STOPS)
})

test("GPT Astra 专属色阶在 150K 到 200K 到橙红、200K 到 272K 到红", () => {
    assert.deepEqual([...GPT_ASTRA_CONTEXT_STOPS], [150_000, 162_500, 175_000, 187_500, 200_000, 272_000])
    assert.deepEqual(rampPosition(149_999, GPT_ASTRA_CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(150_000, GPT_ASTRA_CONTEXT_STOPS), {span: "0", mix: "0%"})
    assert.deepEqual(rampPosition(200_000, GPT_ASTRA_CONTEXT_STOPS), {span: "4", mix: "0%"})
    assert.deepEqual(rampPosition(236_000, GPT_ASTRA_CONTEXT_STOPS), {span: "4", mix: "50%"})
    assert.deepEqual(rampPosition(272_000, GPT_ASTRA_CONTEXT_STOPS), {span: "high", mix: "0%"})
})
