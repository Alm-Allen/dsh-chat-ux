import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import test from "node:test"
import {CONTEXT_STOPS, GPT_ASTRA_CONTEXT_STOPS, contextStopsForModel} from "../src/client/chat/context-meter/context-meter-tone.ts"
import {rampPosition} from "../src/client/chat/ramp.ts"

test("上下文占用色阶按 token 绝对量分段：250K 起步，450K 封顶", () => {
    assert.deepEqual([...CONTEXT_STOPS], [250_000, 283_333, 316_667, 350_000, 400_000, 450_000])
    assert.deepEqual(rampPosition(249_999, CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(250_000, CONTEXT_STOPS), {span: "0", mix: "0%"})
    assert.deepEqual(rampPosition(300_000, CONTEXT_STOPS), {span: "1", mix: "50%"})
    assert.deepEqual(rampPosition(350_000, CONTEXT_STOPS), {span: "3", mix: "0%"})
    assert.deepEqual(rampPosition(400_000, CONTEXT_STOPS), {span: "4", mix: "0%"})
    assert.deepEqual(rampPosition(450_000, CONTEXT_STOPS), {span: "high", mix: "0%"})
})

test("250K~350K 是绿到橙黄，350K~450K 是橙黄到红", () => {
    // 250K 之前全绿；250K 到 350K 内一直落在色阶前半；350K 起进入后半；450K 起全红
    assert.equal(rampPosition(240_000, CONTEXT_STOPS).span, "low")
    assert.equal(rampPosition(250_000, CONTEXT_STOPS).span, "0")
    assert.equal(rampPosition(349_999, CONTEXT_STOPS).span, "2")
    assert.equal(rampPosition(350_000, CONTEXT_STOPS).span, "3")
    assert.equal(rampPosition(449_999, CONTEXT_STOPS).span, "4")
    assert.equal(rampPosition(450_000, CONTEXT_STOPS).span, "high")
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

test("GPT Astra 专属色阶并入后仍按 250K~450K 分段", () => {
    assert.deepEqual([...GPT_ASTRA_CONTEXT_STOPS], [...CONTEXT_STOPS])
    assert.deepEqual(rampPosition(249_999, GPT_ASTRA_CONTEXT_STOPS), {span: "low", mix: "0%"})
    assert.deepEqual(rampPosition(350_000, GPT_ASTRA_CONTEXT_STOPS), {span: "3", mix: "0%"})
    assert.deepEqual(rampPosition(450_000, GPT_ASTRA_CONTEXT_STOPS), {span: "high", mix: "0%"})
})

test("原版渐变的环带与读数共用同一份 token 色阶颜色，不再沿弧铺多色渐变", () => {
    const stylesSource = readFileSync(new URL("../src/client/chat/context-meter/context-meter-styles.ts", import.meta.url), "utf8")
    const compactStyles = stylesSource.replace(/\s+/g, " ")
    assert.ok(compactStyles.includes("[${CONTEXT_GRADIENT_ATTRIBUTE}] button > svg circle[stroke-dasharray] { stroke: currentColor !important; }"))
    assert.ok(compactStyles.includes("[${CONTEXT_GRADIENT_ATTRIBUTE}] button > svg circle[stroke-dasharray] { color: var(--dsh-chat-ux-context-from, currentColor); }"))
    assert.ok(!stylesSource.includes("linearGradient"))
})
