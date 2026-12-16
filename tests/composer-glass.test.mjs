import assert from "node:assert/strict"
import test from "node:test"
import {COMPOSER_GLASS_CSS} from "../src/client/chat/composer-glass/composer-glass-styles.ts"

test("毛玻璃不再在输入区座位上方绘制淡出带", () => {
    assert.ok(!COMPOSER_GLASS_CSS.includes("[data-composer-seat]::before"))
    assert.ok(!COMPOSER_GLASS_CSS.includes("--dsh-composer-fade-h"))
})
