/**
 * 把工作步骤展示的默认档位补成标准，并在每次 ChatUX 版本更新后切到简洁一次。
 *
 * 每次升级写一次 compact；同一版本内读者改回其他档位后不再改动，下一次版本更新再触发。
 * 版本标记放在浏览器本地存储里，写入成功才记录，避免写入失败时误以为已经切过。
 * 没有版本标记的首次加载（老用户升级到本功能，或全新安装）也会切一次。
 */
import type {ConfigForm} from "./settings-scope"

// dsh 的聊天设置条目，工作步骤展示那一项住在它里面
const CHAT_SETTINGS_NAMESPACE = "ui-chat"

const TRANSCRIPT_VIEW_FIELD = "transcriptView"

const TRANSCRIPT_VIEW_STANDARD = "standard"

const TRANSCRIPT_VIEW_COMPACT = "compact"

const COMPACT_SWITCHED_VERSION_KEY = "dsh-chat-ux:compact-switched-version"

// ui-chat 那一条里这一处只读这一个字段
interface ChatSettingsLike {
    // 读者显式选过的档位，缺席时由客户端那侧的默认值说了算
    transcriptView?: string | null | undefined
}

interface TranscriptVersionStorage {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
}

interface ParsedVersion {
    readonly core: readonly number[]
    readonly prerelease: readonly string[]
}

export function applyTranscriptViewDefault(
    forms: { get<T>(entryId: string): ConfigForm<T> },
    version: string,
    storage: TranscriptVersionStorage | null = browserStorage(),
): () => void {
    const form = forms.get<ChatSettingsLike>(CHAT_SETTINGS_NAMESPACE)
    let written = false
    let migrationAttemptedVersion: string | null = null
    let migrationInFlight = false
    const fillDefaultOnce = (): void => {
        if (migrationInFlight) return
        const snapshot = form.getSnapshot()
        if (snapshot.status !== "ready") return
        if (snapshot.writable === false) return
        if (storage !== null) {
            const storedVersion = readStoredVersion(storage)
            if (storedVersion !== undefined && shouldSwitchToCompact(version, storedVersion)) {
                if (migrationAttemptedVersion === version) return
                migrationAttemptedVersion = version
                migrationInFlight = true
                void form.set(TRANSCRIPT_VIEW_FIELD, TRANSCRIPT_VIEW_COMPACT).then(accepted => {
                    migrationInFlight = false
                    if (accepted) {
                        written = true
                        writeStoredVersion(storage, version)
                    }
                }, () => {
                    migrationInFlight = false
                })
                return
            }
        }
        if (written) return
        const userSection = snapshot.user
        const selectedMode = typeof userSection === "object" && userSection !== null
            ? (userSection as Record<string, unknown>)[TRANSCRIPT_VIEW_FIELD] ?? undefined
            : undefined
        // 用户层里写过这个字段就不再动手，写的是 null 也算写过
        if (selectedMode !== undefined) return
        written = true
        void form.set(TRANSCRIPT_VIEW_FIELD, TRANSCRIPT_VIEW_STANDARD)
    }
    // 共享表单常常比插件先到，那一次快照变化就不会再来，所以订阅之前先看一眼
    fillDefaultOnce()
    return form.subscribe(fillDefaultOnce)
}

function browserStorage(): TranscriptVersionStorage | null {
    if (typeof window === "undefined") return null
    try {
        return window.localStorage
    } catch (_error) {
        return null
    }
}

function readStoredVersion(storage: TranscriptVersionStorage): string | null | undefined {
    try {
        return storage.getItem(COMPACT_SWITCHED_VERSION_KEY)
    } catch (_error) {
        return undefined
    }
}

function writeStoredVersion(storage: TranscriptVersionStorage, version: string): void {
    try {
        storage.setItem(COMPACT_SWITCHED_VERSION_KEY, version)
    } catch (_error) {
        // 存储不可写时这次切换无法记下，下一次加载会再试一次
    }
}

function shouldSwitchToCompact(currentVersion: string, storedVersion: string | null): boolean {
    if (storedVersion === null || storedVersion.trim() === "") return true
    const current = parseVersion(currentVersion)
    const stored = parseVersion(storedVersion)
    if (current === null) return false
    if (stored === null) return true
    return compareVersions(current, stored) > 0
}

function parseVersion(version: string): ParsedVersion | null {
    const withoutBuild = version.split("+")[0] ?? ""
    const dash = withoutBuild.indexOf("-")
    const coreText = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash)
    const prereleaseText = dash === -1 ? "" : withoutBuild.slice(dash + 1)
    if (coreText === "") return null
    const parts = coreText.split(".")
    if (parts.some(part => !/^\d+$/.test(part))) return null
    return {
        core: parts.map(part => Number(part)),
        prerelease: prereleaseText === "" ? [] : prereleaseText.split("."),
    }
}

function compareVersions(left: ParsedVersion, right: ParsedVersion): number {
    const coreLength = Math.max(left.core.length, right.core.length)
    for (let index = 0; index < coreLength; index++) {
        const difference = (left.core[index] ?? 0) - (right.core[index] ?? 0)
        if (difference !== 0) return difference
    }
    if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0
    if (left.prerelease.length === 0) return 1
    if (right.prerelease.length === 0) return -1
    const prereleaseLength = Math.max(left.prerelease.length, right.prerelease.length)
    for (let index = 0; index < prereleaseLength; index++) {
        const leftPart = left.prerelease[index]
        const rightPart = right.prerelease[index]
        if (leftPart === undefined) return -1
        if (rightPart === undefined) return 1
        if (leftPart === rightPart) continue
        const leftNumber = /^\d+$/.test(leftPart) ? Number(leftPart) : null
        const rightNumber = /^\d+$/.test(rightPart) ? Number(rightPart) : null
        if (leftNumber !== null && rightNumber !== null) return leftNumber - rightNumber
        if (leftNumber !== null) return -1
        if (rightNumber !== null) return 1
        return leftPart < rightPart ? -1 : 1
    }
    return 0
}
