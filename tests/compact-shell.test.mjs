import assert from "node:assert/strict"
import test from "node:test"
import {
    COMPACT_FLOW_ATTRIBUTE,
    COMPACT_HEAD_ATTRIBUTE,
    COMPACT_BODY_ATTRIBUTE,
    COMPACT_SECTION_CSS,
    COMPACT_MOTION_ATTRIBUTE,
    COMPACT_SHELL_CSS,
    COMPACT_SELECTOR,
    COMPACT_TIMER_ATTRIBUTE,
    formatCompactElapsed,
    isInsideCompact,
} from "../src/client/chat/compact/compact-styles.ts"

test("简洁档样式全部限定在 html 标记下，并隐藏原生重复内容与历史思考", () => {
    assert.equal(COMPACT_SELECTOR, "[data-chat-ux-compact]")
    assert.ok(COMPACT_SHELL_CSS.includes(COMPACT_FLOW_ATTRIBUTE))
    assert.ok(COMPACT_SECTION_CSS.includes(COMPACT_BODY_ATTRIBUTE))
    assert.ok(COMPACT_SECTION_CSS.includes(COMPACT_HEAD_ATTRIBUTE))
    assert.ok(COMPACT_SECTION_CSS.includes(COMPACT_MOTION_ATTRIBUTE))
    assert.ok(COMPACT_SECTION_CSS.includes(COMPACT_TIMER_ATTRIBUTE))
    const withoutComments = COMPACT_SHELL_CSS.replace(/\/\*[\s\S]*?\*\//g, "")
    for (const block of withoutComments.split("}")) {
        const brace = block.indexOf("{")
        if (brace < 0) continue
        const selectorList = block.slice(0, brace).trim()
        assert.notEqual(selectorList, "")
        for (const selector of selectorList.split(",")) {
            assert.ok(selector.trim().startsWith("html[data-chat-ux-compact]"), `未隔离的选择器: ${selector.trim()}`)
        }
    }
    assert.ok(COMPACT_SHELL_CSS.includes('[data-chat-running] > :not([role="status"])'))
    assert.ok(COMPACT_SHELL_CSS.includes('[data-chat-group-key]:has([data-chat-group-part="reasoning"])'))
    assert.ok(COMPACT_SHELL_CSS.includes("[data-variant=\"think\"]"))
    assert.ok(COMPACT_SHELL_CSS.includes("[data-chat-group-part=\"reasoning\"]"))
    assert.ok(COMPACT_SECTION_CSS.includes("font-family: var(--ds-font-family-code)"))
    assert.ok(COMPACT_SECTION_CSS.includes("font-variant-numeric: tabular-nums"))
    assert.ok(!COMPACT_SHELL_CSS.includes("正在思考"))
    assert.ok(!COMPACT_SHELL_CSS.includes("预计"))
})

test("轮次标题与计时沿用思考字号，只有展开的内容区有顶部阴影", () => {
    for (const css of [COMPACT_SHELL_CSS, COMPACT_SECTION_CSS]) {
        assert.ok(css.includes("font-size: max(11px, calc(var(--dsh-content-font-size, 14px) - 2px))"))
        assert.ok(css.includes("var(--dsw-alias-label-primary"))
        assert.doesNotMatch(css, /label-tertiary|font-size-secondary|opacity:/)
    }
    assert.ok(COMPACT_SECTION_CSS.includes("min-height: 33px"))
    const shadow = COMPACT_SECTION_CSS.split(`[${COMPACT_BODY_ATTRIBUTE}]:not([hidden])::before {`)[1]?.split("}")[0]
    assert.ok(shadow?.includes("position: sticky;") && shadow.includes("pointer-events: none;") && shadow.includes("box-shadow:"))
})

test("新轮次和标准档同样限高、始终只保留一根纵向滚动条，并继承宿主滚动条主题", () => {
    assert.ok(COMPACT_SHELL_CSS.includes("max-height: none"))
    assert.ok(COMPACT_SECTION_CSS.includes("max-height: min(400px, 50vh)"))
    assert.ok(COMPACT_SECTION_CSS.includes("overflow-y: auto"))
    assert.ok(COMPACT_SECTION_CSS.includes("scrollbar-gutter: stable"))
    assert.ok(COMPACT_SECTION_CSS.includes("var(--dsh-scrollbar-width, 5px)"))
    assert.ok(COMPACT_SECTION_CSS.includes("::-webkit-scrollbar-thumb:hover"))
    assert.ok(COMPACT_SECTION_CSS.includes("var(--dsh-scrollbar-thumb-hover)"))
    assert.ok(COMPACT_SECTION_CSS.includes("background: var(--dsh-scrollbar-thumb)"))
    assert.match(COMPACT_SECTION_CSS, /@supports not selector\(::-webkit-scrollbar\)\s*\{[^}]+scrollbar-width: thin;/)
})

test("简洁档只识别带标记的元素，退出后旧折叠模块恢复接管", () => {
    const marker = {}
    const inside = {closest: selector => selector === COMPACT_SELECTOR ? marker : null}
    const outside = {closest: () => null}
    assert.equal(isInsideCompact(inside), true)
    assert.equal(isInsideCompact(outside), false)
})

test("简洁档耗时用与宿主一致的中英文紧凑格式", () => {
    assert.equal(formatCompactElapsed(0, false), "0s")
    assert.equal(formatCompactElapsed(999, false), "0s")
    assert.equal(formatCompactElapsed(1000, false), "1s")
    assert.equal(formatCompactElapsed(59000, false), "59s")
    assert.equal(formatCompactElapsed(60000, false), "1m0s")
    assert.equal(formatCompactElapsed(65000, false), "1m5s")
    assert.equal(formatCompactElapsed(3661000, false), "61m1s")
    assert.equal(formatCompactElapsed(1000, true), "1秒")
    assert.equal(formatCompactElapsed(65000, true), "1分5秒")
    assert.equal(formatCompactElapsed(-500, true), "0秒")
})
