import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
import {createRequire} from "node:module"

// 可选的真浏览器回归，先构建；不把浏览器加入插件的运行依赖。
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core")
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH})
try {
    const page = await browser.newPage()
    page.setDefaultTimeout(3000)
    const errors = []
    page.on("pageerror", error => errors.push(error.message))
    await page.setContent(`
        <style>
            body { font: 16px/24px Arial; margin: 0 }
            #card { width: 215px; max-height: 130px; overflow: auto }
            #host { position: relative }
            #editor { box-sizing: border-box; padding: 4px 8px 0 14px; white-space: pre-wrap; overflow-wrap: anywhere }
            p { margin: 0 }
            [data-composer-expandable] #editor { padding-right: 32px }
        </style>
        <div id="card" data-composer-card><div id="host">
            <div data-composer-input contenteditable="true" id="editor"></div>
        </div></div>
    `)

    // 只载入光标依赖的 CommonJS 模块，不启动宿主或接触会话。
    await page.evaluate(() => {
        window.modules = {}
        window.require = path => modules[path.split("/").pop()]
    })
    for (const id of ["dom-contract", "chat/motion/scheduler", "chat/caret/caret-motion", "chat/caret/caret-motion-styles"]) {
        const source = await readFile(new URL(`../build/client/${id}.js`, import.meta.url), "utf8")
        await page.addScriptTag({content: `(function(exports) {
${source}
})(modules["${id.split("/").pop()}"] = {})`})
    }
    await page.addStyleTag({content: await page.evaluate(() => modules["caret-motion-styles"].CARET_MOTION_CSS)})
    await page.evaluate(() => {
        window.controller = modules["caret-motion"].installCaretMotion(() => "typing")
        window.aligned = row => {
            const selection = getSelection()
            const paragraph = editor.children[row]
            if (!selection.isCollapsed || !paragraph.contains(selection.focusNode)) return false
            const target = paragraph.querySelector("br")?.getBoundingClientRect() ?? selection.getRangeAt(0).getClientRects()[0]
            const caret = document.querySelector("[data-chat-ux-caret-visible]")?.getBoundingClientRect()
            return !!target && !!caret && Math.abs(target.x - caret.x) <= 1 && Math.abs(target.y - caret.y) <= 1
        }
        editor.focus()
        editor.innerHTML = "<p><span>first</span></p><p><br></p><p><br></p><p><span>last</span></p>"
        getSelection().collapse(editor.firstChild.firstChild.firstChild, 2)
    })
    const checkRow = row => page.waitForFunction(index => aligned(index), row)
    const checkNative = () => page.waitForFunction(() => !editor.hasAttribute("data-chat-ux-caret")
        && !document.querySelector("[data-chat-ux-caret-visible]"))
    await checkRow(0)
    for (const [key, row] of [["ArrowDown", 1], ["ArrowDown", 2], ["ArrowDown", 3], ["ArrowUp", 2], ["ArrowUp", 1]]) {
        await page.keyboard.press(key)
        await checkRow(row)
    }
    await page.evaluate(() => getSelection().collapse(editor.children[1], 1))
    await checkRow(1)

    // 模拟 Lexical 接管粘贴后只改 DOM 和选区，不再触发 beforeinput。
    const snapped = await page.evaluate(async () => {
        editor.dispatchEvent(new ClipboardEvent("paste", {bubbles: true}))
        editor.innerHTML = `<p>${"a".repeat(21)}</p>`
        getSelection().collapse(editor.firstChild.firstChild, 21)
        await new Promise(requestAnimationFrame)
        return aligned(0)
    })
    assert.ok(snapped, "粘贴后的第一帧应直接对齐新选区")
    const previousY = await page.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().y)
    await page.evaluate(() => card.setAttribute("data-composer-expandable", ""))
    await page.waitForFunction(y => getSelection().getRangeAt(0).getBoundingClientRect().y > y && aligned(0), previousY)

    // 同一偏移有两个行盒时交回浏览器，离开边界后恢复。
    const boundary = await page.evaluate(() => {
        const text = editor.firstChild.firstChild
        const range = document.createRange()
        for (let offset = 1; offset < text.length; offset++) {
            range.setStart(text, offset)
            range.collapse(true)
            if (range.getClientRects().length < 2) continue
            getSelection().collapse(text, offset)
            return offset
        }
        return null
    })
    assert.notEqual(boundary, null, "测试文本应当软折行")
    await checkNative()
    await page.evaluate(() => getSelection().collapse(editor.firstChild.firstChild, 2))
    await checkRow(0)
    await page.evaluate(() => getSelection().selectAllChildren(editor))
    await checkNative()
    await page.evaluate(() => controller.dispose())
    assert.equal(await page.locator("[data-chat-ux-caret-layer]").count(), 0)
    assert.deepEqual(errors, [])
} finally {
    await browser.close()
}
