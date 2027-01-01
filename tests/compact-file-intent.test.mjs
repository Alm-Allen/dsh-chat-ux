import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"

const {readFileIntent} = await import("../src/client/chat/compact/file-intent.ts")

test("文件路径必须是已经闭合的字面量，不猜分支、注释或字符串中的调用", () => {
    const call = `await tools.write({file_path: "a.ts", content: "one"})`
    for (const text of [
        `// ${call}`, `if (ok) ${call}`, `const demo = '${call}'`, `flag && ${call}`,
        `await tools.edit({ file_path: name`, `await tools.edit({file_path: "a.ts`,
        `await tools.edit({file_path: "a." + ext`, 'await tools.edit({file_path: `${dir}/x`',
        `await tools.read({file_path: "x"})`, `${call}; await tools.bash({command: "echo"})`,
        `await tools.write({file_path:"x",content:["one"].join(",")})`,
    ]) assert.equal(readFileIntent(text), null, text)
})

test("全部替换保留文件名但不把单次替换的行数当总数", () => {
    const edit = 'await tools.edit({file_path: "a.ts", old_string: "a", new_string: "b", replace_all: '
    assert.deepEqual(readFileIntent(edit + "tr"), {tool: "edit", path: "a.ts"})
    assert.deepEqual(readFileIntent(edit + "true})"), {tool: "edit", path: "a.ts"})
    assert.deepEqual(readFileIntent(edit + "false})"), {tool: "edit", path: "a.ts", removed: 1, added: 1})
})

test("同一调用的文件名与内容行数随代码逐步出现", () => {
    const opening = `const output = await tools.write({ file_path: "src/a.ts", `
    assert.deepEqual(readFileIntent(opening), {tool: "write", path: "src/a.ts"})
    assert.deepEqual(readFileIntent(opening + `content: ["first", "sec`), {tool: "write", path: "src/a.ts", added: 2})
    const body = `content: ["first", "second"].join("\\n")})`
    assert.deepEqual(readFileIntent(opening + body), {tool: "write", path: "src/a.ts", added: 2})
    const next = `; inspect(await tools.edit({file_path: 'b.ts', old_string: "one\\n", new_string: "a\\nb`
    assert.deepEqual(readFileIntent(opening + body + next), {tool: "edit", path: "b.ts", removed: 1, added: 2})
})

test("补丁只展示当前已确认文件和该文件的统计", () => {
    const opening = `inspect(await tools.apply_patch({input: "*** Begin Patch\\n*** Update File: a.`
    assert.equal(readFileIntent(opening), null)
    const old = opening + `ts\\n@@\\n-old\\n+new\\n`
    assert.deepEqual(readFileIntent(old), {tool: "apply_patch", path: "a.ts", added: 1, removed: 1})
    assert.deepEqual(readFileIntent(old + `*** Add File: b.ts\\n+file\\n`), {tool: "apply_patch", path: "b.ts", added: 1})
    const lines = ["*** Begin Patch", "*** Delete File: a.ts", "*** End Patch"]
    const program = `await tools.apply_patch({input: ${JSON.stringify(lines)}.join("\\n")})`
    assert.deepEqual(readFileIntent(program), {tool: "apply_patch", path: "a.ts"})
})
