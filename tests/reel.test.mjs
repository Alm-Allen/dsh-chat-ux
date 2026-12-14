import assert from "node:assert/strict"
import test from "node:test"
import {PACE_STEP_MS} from "../src/client/chat/paced-value.ts"
import {REEL_TURN_FAST_MS, REEL_TURN_MS, reelDelayMs} from "../src/client/chat/reel/reel-styles.ts"

test("文件变更行从一位到六位都能在下一拍前落定", () => {
    const delayList = [0, 15, 30, 45, 60, 60]
    for (const [place, delay] of delayList.entries()) {
        assert.equal(reelDelayMs(place, true), delay)
        assert.ok(delay + REEL_TURN_FAST_MS < PACE_STEP_MS)
    }
})

test("百分比和程序行次数保留常规的逐位延迟与时长", () => {
    assert.equal(REEL_TURN_MS, 500)
    for (let place = 0; place < 6; place++) assert.equal(reelDelayMs(place, false), place * 70)
})
