import assert from "node:assert/strict"
import test from "node:test"
import {patchHunks, readPatch} from "../src/client/chat/file-mutation/patch-preview.ts"

const addedLines = count => Array.from({length: count}, (_, index) => "+line " + index)
const cwd = "E:/project"
const multiFile = [
    "*** Begin Patch", "*** Add File: build.rs", ...addedLines(23),
    "*** Update File: src/main.rs", "@@", " unchanged", "-old", ...addedLines(52), "*** End Patch",
].join("\r\n")

test("多文件补丁逐字符到达，路径等头部完整，计数从正负号开始且不重复", () => {
    const view = {}
    const firstPath = multiFile.indexOf("+line")
    const secondPath = multiFile.indexOf("@@")
    for (let i = 0; i <= multiFile.length; i++) {
        const input = multiFile.slice(0, i)
        const preview = readPatch(input, view)
        assert.equal(preview.files.length, Number(i >= firstPath) + Number(i >= secondPath))
        assert.equal(preview.added, input.match(/^\+/gm)?.length ?? 0)
        assert.equal(preview.removed, input.match(/^-/gm)?.length ?? 0)
        assert.deepEqual(readPatch(input, view), preview)
        assert.deepEqual(readPatch(undefined, view), preview)
    }
    assert.equal(readPatch(undefined, {}), null)
})

test("全新文件执行后 diffs 为空，保留 147 个新增行和末尾空行", () => {
    const input = ["*** Begin Patch", "*** Add File: src/net.rs", ...addedLines(146), "+", "*** End Patch"].join("\n")
    const preview = readPatch(input)
    assert.equal(preview.added, 147)
    const hunks = patchHunks(input, preview, cwd, {applied: [], stopped: false, output: null})
    assert.equal(hunks.length, 1)
    assert.equal(hunks[0].oldText, null)
    assert.equal(hunks[0].newText.split("\n").length - 1, 147)
    assert.ok(hunks[0].newText.endsWith("\n\n"))
})

test("双文件补丁合计 +75 -1，结算时补回新建文件并优先保留真实修改", () => {
    const preview = readPatch(multiFile)
    assert.deepEqual([preview.added, preview.removed], [75, 1])
    const intended = patchHunks(multiFile, preview, cwd)
    assert.equal(intended[1].oldText, "unchanged\nold\n")
    const applied = {path: "E:\\project\\src\\main.rs", oldText: "old", newText: "real"}
    const result = {applied: [applied], stopped: false, output: null}
    assert.deepEqual(patchHunks(multiFile, preview, cwd, result), [intended[0], applied])
    const overwrite = {path: "e:/project/BUILD.RS", oldText: "existing", newText: "updated"}
    result.applied.push(overwrite)
    assert.deepEqual(patchHunks(multiFile, preview, cwd, result), [overwrite, applied])
})

test("中断不推测成功，部分执行只补回 Completed 段里已确认的新建文件", () => {
    const input = multiFile.replace("*** End Patch", "*** Add File: skipped.rs\n+skipped\n*** End Patch")
    const preview = readPatch(input)
    const result = {applied: [], stopped: true, output: null}
    assert.equal(patchHunks(input, preview, cwd, result), null)
    result.output = "Patch stopped after 1 of 3 operations.\nCompleted:\nA E:/project/build.rs\nFailed:\nA skipped.rs"
    assert.deepEqual(patchHunks(input, preview, cwd, result).map(hunk => hunk.path), ["build.rs"])
    result.output = null
    result.applied = [{path: "src/main.rs", oldText: "old", newText: "actual"}]
    assert.deepEqual(patchHunks(input, preview, cwd, result), result.applied)
})

test("移动只链接目标，删除只有实际结果才能给行数，上下文中的补丁标记不生成路径", () => {
    const input = [
        "<<EOF", "*** Begin Patch", "*** Update File: a b.ts", "*** Move to: c.ts",
        "@@", " *** Add File: fake", "-one", "+two", "@@ another", "+more", "*** End of File",
        "*** Delete File: gone", "*** End Patch", "EOF",
    ].join("\n")
    const preview = readPatch(input)
    assert.deepEqual(preview.files.map(file => [file.path, file.moveTo]), [["a b.ts", "c.ts"], ["gone", undefined]])
    assert.deepEqual([preview.added, preview.removed], [2, 1])
    assert.deepEqual(patchHunks(input, preview, cwd).map(hunk => hunk.path), ["c.ts", "c.ts"])
    const deletion = {path: "gone", oldText: "deleted", newText: ""}
    assert.deepEqual(patchHunks(input, preview, cwd, {applied: [deletion], stopped: false}), [deletion])
})

test("不完整补丁不生成卡片，失去参数时仍保留真实结果", () => {
    const input = "*** Begin Patch\n*** Add File: a\n+prefix"
    assert.equal(patchHunks(input, readPatch(input), cwd), null)
    const applied = [{path: "a", oldText: null, newText: "complete"}]
    assert.deepEqual(patchHunks(undefined, null, cwd, {applied, stopped: false}), applied)
})
