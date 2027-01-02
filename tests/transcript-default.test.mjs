import assert from "node:assert/strict"
import test from "node:test"
import "./compact-source.mjs"

const {applyTranscriptViewDefault} = await import("../src/client/settings/transcript-default.ts")

const flush = () => new Promise(resolve => setImmediate(resolve))

function createStorage() {
    const values = new Map()
    return {
        values,
        getItem(key) {
            return values.has(key) ? values.get(key) : null
        },
        setItem(key, value) {
            values.set(key, value)
        },
    }
}

function createForm({user = {}, accepted = true, status = "ready", writable = true} = {}) {
    const control = {accepted}
    const state = {status, writable, user: {...user}, revision: 1}
    const listeners = new Set()
    const writes = []
    const form = {
        getSnapshot() {
            return state
        },
        subscribe(listener) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
        set(field, value) {
            writes.push([field, value])
            if (!control.accepted) return Promise.resolve(false)
            state.user = {...state.user, [field]: value}
            state.revision += 1
            for (const listener of [...listeners]) listener()
            return Promise.resolve(true)
        },
    }
    return {form, state, writes, control}
}

function start(form, version, storage) {
    const namespaces = []
    const stop = applyTranscriptViewDefault({
        get(entryId) {
            namespaces.push(entryId)
            return form
        },
    }, version, storage)
    assert.deepEqual(namespaces, ["ui-chat"])
    return stop
}

test("每个新版本切一次简洁，同一版本内不再覆盖手选档位", async () => {
    const storage = createStorage()
    const first = createForm({user: {transcriptView: "standard"}})
    const stopFirst = start(first.form, "0.9.0", storage)
    await flush()
    assert.deepEqual(first.writes, [["transcriptView", "compact"]])
    assert.deepEqual([...storage.values.values()], ["0.9.0"])
    stopFirst()

    const reloaded = createForm({user: {transcriptView: "standard"}})
    const stopReloaded = start(reloaded.form, "0.9.0", storage)
    await flush()
    assert.deepEqual(reloaded.writes, [])
    stopReloaded()

    const next = createForm({user: {transcriptView: "standard"}})
    const stopNext = start(next.form, "0.10.0", storage)
    await flush()
    assert.deepEqual(next.writes, [["transcriptView", "compact"]])
    assert.deepEqual([...storage.values.values()], ["0.10.0"])
    stopNext()
})

test("降级和预发布回退不触发切换", async () => {
    const storage = createStorage()
    const current = createForm({user: {transcriptView: "standard"}})
    const stopCurrent = start(current.form, "0.10.0", storage)
    await flush()
    assert.deepEqual(current.writes, [["transcriptView", "compact"]])
    stopCurrent()

    const older = createForm({user: {transcriptView: "standard"}})
    const stopOlder = start(older.form, "0.9.9", storage)
    await flush()
    assert.deepEqual(older.writes, [])
    stopOlder()

    const prerelease = createForm({user: {transcriptView: "standard"}})
    const stopPrerelease = start(prerelease.form, "0.10.0-rc.1", storage)
    await flush()
    assert.deepEqual(prerelease.writes, [])
    stopPrerelease()
})

test("切换写入失败不记录版本，下次加载仍会重试", async () => {
    const storage = createStorage()
    const failed = createForm({user: {transcriptView: "standard"}, accepted: false})
    const stopFailed = start(failed.form, "1.0.0", storage)
    await flush()
    assert.deepEqual(failed.writes, [["transcriptView", "compact"]])
    assert.equal(storage.values.size, 0)
    stopFailed()

    const retry = createForm({user: {transcriptView: "standard"}})
    const stopRetry = start(retry.form, "1.0.0", storage)
    await flush()
    assert.deepEqual(retry.writes, [["transcriptView", "compact"]])
    assert.deepEqual([...storage.values.values()], ["1.0.0"])
    stopRetry()
})

test("没有版本更新时仍补原本的标准默认，存储不可用则不强制切换", async () => {
    const storage = createStorage()
    const seed = createForm({user: {transcriptView: "standard"}})
    const stopSeed = start(seed.form, "1.0.0", storage)
    await flush()
    assert.deepEqual(seed.writes, [["transcriptView", "compact"]])
    stopSeed()

    const emptyUser = createForm()
    const stopEmpty = start(emptyUser.form, "1.0.0", storage)
    await flush()
    assert.deepEqual(emptyUser.writes, [["transcriptView", "standard"]])
    stopEmpty()

    const unavailable = createForm()
    const stopUnavailable = start(unavailable.form, "1.0.0", null)
    await flush()
    assert.deepEqual(unavailable.writes, [["transcriptView", "standard"]])
    stopUnavailable()
})
