import {createWhaleRenderer, whale} from "./whale"
import {COMPACT_ATTRIBUTE as A} from "./motion-styles"

/** 同一个简洁档共享一张透明度图集。生成后结束 Worker，播放不占用 JS 帧循环。 */
export function createWhalePlayback() {
    const icons = new Map<HTMLElement, number>()
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let worker: Worker | null = null
    let atlas: string | null = null
    let still: string | null = null
    let failed = typeof Worker !== "function" || typeof OffscreenCanvas !== "function"
    let disposed = false

    function stopWorker(): void {
        worker?.terminate()
        worker = null
    }

    function show(icon: HTMLElement, start: number): void {
        if (reduced.matches || failed) {
            // 减弱动态或不支持离屏画布时共享一帧静止点阵，不回退到主线程动画。
            if (!still) {
                const canvas = document.createElement("canvas")
                canvas.width = canvas.height = whale.CELL_SIZE
                const context = canvas.getContext("2d")
                if (!context) return
                const model = whale.createWhaleParticleModel()
                context.scale(whale.RASTER_SCALE, whale.RASTER_SCALE)
                whale.drawWhaleFrame(context, model, 0, true)
                still = canvas.toDataURL()
            }
            const mark = document.createElement("span")
            mark.setAttribute(A.still, "")
            mark.style.maskImage = `url("${still}")`
            icon.replaceChildren(mark)
            return
        }
        if (!atlas) return
        const rows = document.createElement("span")
        const sheet = document.createElement("span")
        rows.setAttribute(A.rows, "")
        sheet.setAttribute(A.sheet, "")
        sheet.style.maskImage = `url("${atlas}")`
        // 两轴使用同一时钟；负延迟直接接上本轮相位，不从头重播。
        const phase = Math.max(0, Date.now() - start) % whale.ICON_CYCLE_MS
        rows.style.animationDelay = sheet.style.animationDelay = `-${phase}ms`
        rows.append(sheet)
        icon.replaceChildren(rows)
    }

    function refresh(): void {
        if (disposed) return
        if (reduced.matches) stopWorker()
        if (atlas || failed || reduced.matches) {
            for (const [icon, start] of icons) show(icon, start)
            return
        }
        if (worker || !icons.size) return
        // 后台只生成固定图集，不读取路径、消息或会话状态。
        const source = [
            "const renderer = (", createWhaleRenderer.toString(), ")();",
            "self.onmessage = () => renderer.renderAtlas().then(",
            "blob => self.postMessage(blob), () => self.postMessage(null));",
        ]
        const fallback = (): void => {
            stopWorker()
            failed = true
            refresh()
        }
        let url: string | null = null
        try {
            url = URL.createObjectURL(new Blob(source, {type: "text/javascript"}))
            const task = new Worker(url, {name: "dsh-chat-ux-whale"})
            worker = task
            task.onerror = fallback
            task.onmessage = ({data}: MessageEvent<Blob | null>) => {
                if (disposed || worker !== task) return
                if (!data) return fallback()
                stopWorker()
                atlas = URL.createObjectURL(data)
                refresh()
            }
            task.postMessage(null)
        } catch {
            fallback()
        } finally {
            if (url) URL.revokeObjectURL(url)
        }
    }

    const visibility = new Set<Element>()
    const syncVisibility = (): void => {
        for (const icon of icons.keys()) {
            icon.toggleAttribute(A.paused, document.hidden || !visibility.has(icon))
        }
    }
    const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting && entry.target.isConnected) visibility.add(entry.target)
            else visibility.delete(entry.target)
        }
        syncVisibility()
    }) : null
    reduced.addEventListener("change", refresh)
    document.addEventListener("visibilitychange", syncVisibility)
    return {
        mount(icon: HTMLElement, turnStart: number | null) {
            const start = turnStart ?? Date.now()
            icons.set(icon, start)
            if (observer) observer.observe(icon)
            else visibility.add(icon)
            syncVisibility()
            if (atlas || failed || reduced.matches) show(icon, start)
            else refresh()
            return () => {
                observer?.unobserve(icon)
                visibility.delete(icon)
                icons.delete(icon)
            }
        },
        dispose() {
            disposed = true
            stopWorker()
            observer?.disconnect()
            visibility.clear()
            icons.clear()
            reduced.removeEventListener("change", refresh)
            document.removeEventListener("visibilitychange", syncVisibility)
            if (atlas) URL.revokeObjectURL(atlas)
            atlas = null
            still = null
        },
    }
}
