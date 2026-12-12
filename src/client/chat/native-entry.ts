import type {SlotsService} from "./file-mutation/file-mutation-row"

export interface NativeSlots extends SlotsService {
    entriesOfSlot(name: string): readonly NativeEntry[]
    subscribe(name: string, listener: () => void): () => void
}

// 目标座位和提供操作的插件可以任意先后加载。只在原生条目更替时重挂，卸载后交回座位。
export function followNativeEntry(slots: NativeSlots, target: string, source: string, key: string,
                                  install: (entry: NativeEntry) => (() => void) | undefined): void {
    slots.inject(target, () => {
        let current: NativeEntry | undefined
        let dispose: (() => void) | undefined
        const sync = () => {
            const next = slots.entriesOfSlot(source).find(entry => entry.options.key === key)
            if (next === current) return
            dispose?.()
            current = next
            dispose = next ? install(next) : undefined
        }
        sync()
        const stop = slots.subscribe(source, sync)
        return () => {
            stop()
            dispose?.()
        }
    })
}

interface NativeEntry {
    options: {key?: string | undefined}
    store?: object | undefined
    inject?: ((sessionId: string) => unknown) | undefined
    locale?: string | undefined
}
