import {createRoot, type Root} from "react-dom/client"
import {DigitReel} from "../reel/digit-reel"
import {COMPACT_ATTRIBUTE as A} from "./motion-styles"

/** 只在有读数时挂载。正负号固定，增减量各自按位滚动，读屏由组头按钮统一提供。 */
export function createCompactCounts(container: HTMLElement) {
    let host: HTMLSpanElement | undefined
    let root: Root | undefined
    let shownAdded: number | undefined
    let shownRemoved: number | undefined

    const dispose = (): void => {
        root?.unmount()
        host?.remove()
        host = undefined
        root = undefined
    }

    function update(nextAdded?: number, nextRemoved?: number): boolean {
        const added = normalizeCount(nextAdded)
        const removed = normalizeCount(nextRemoved)
        if (added === shownAdded && removed === shownRemoved) return false
        shownAdded = added
        shownRemoved = removed
        if (added === undefined && removed === undefined) {
            dispose()
            return true
        }
        if (!root) {
            host = container.ownerDocument.createElement("span")
            host.setAttribute(A.count, "")
            container.appendChild(host)
            root = createRoot(host)
        }
        root.render(<>
            {added !== undefined && <span {...{[A.added]: ""}}>
                <DigitReel text={`+${added}`} prefix="+" suffix="" rolling diffPhase="live" spoken={false}/>
            </span>}
            {removed !== undefined && <span {...{[A.removed]: ""}}>
                <DigitReel text={`-${removed}`} prefix="-" suffix="" rolling diffPhase="live" spoken={false}/>
            </span>}
        </>)
        return true
    }
    return {update, dispose}
}

function normalizeCount(value: number | undefined): number | undefined {
    if (value === undefined || !Number.isFinite(value)) return undefined
    return Math.max(0, Math.trunc(value))
}
