/** 保留有界滚动缓冲，窗口左移时只追加真正的新字。 */
export function appendedTail(previous: string, next: string): string | undefined {
    if (next.startsWith(previous)) return next.slice(previous.length)
    if (!next.startsWith("…")) return undefined
    const tail = next.slice(1)
    const anchor = tail.slice(0, 6)
    if (anchor.length < 6) return undefined
    for (let start = previous.indexOf(anchor); start >= 0; start = previous.indexOf(anchor, start + 1)) {
        const overlap = previous.slice(start)
        if (tail.startsWith(overlap)) return tail.slice(overlap.length)
    }
    return undefined
}
