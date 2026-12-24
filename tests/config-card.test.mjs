import assert from "node:assert/strict"
import test from "node:test"
import {CARD_CLASS, CARD_CSS} from "../src/client/settings/config-card-styles.ts"

test("设置页用分组卡片与设置行的骨架，不再靠缩进竖线分组", () => {
    assert.ok(CARD_CSS.includes("." + CARD_CLASS.groupCard))
    assert.ok(CARD_CSS.includes("background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2))"))
    assert.ok(CARD_CSS.includes("min-height: 58px"))
    assert.ok(CARD_CSS.includes("." + CARD_CLASS.info))
    assert.ok(!CARD_CSS.includes("child-row"))
})
