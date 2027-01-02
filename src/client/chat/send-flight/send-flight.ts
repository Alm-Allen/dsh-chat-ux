/**
 * 发送气泡的起飞与落地。
 *
 * 提交那一刻抓下输入卡片、挂上与它逐像素重合的替身；等 dsh 的即发即显行出现后起飞；落定时移除替身、
 * 把回显行放出来。起点抓不到、起终点跨屏或用户关闭开关时一次都不动手。
 *
 * **输入卡片自始至终不藏。** 它一直在读者眼皮底下，气泡是从它上面升起来的；藏了它，读者会以为
 * 输入框连同草稿一起没了。替身挂着等回显时几乎透明（见 `SLAB_HOLD_OPACITY`），起飞那一刻才显形。
 *
 * 回显行必须在起飞那一帧绘制前藏住；后台标签页 rAF 会停，所以另设兜底定时器保证消息一定被放出来。
 */
import {motion} from "../motion/scheduler"
import {CHAT_FLOW_SELECTOR, COMPOSER_CARD_SELECTOR, COMPOSER_INPUT_SELECTOR, HERO_CONVERSATION_SELECTOR, SUBMISSION_ECHO_SELECTOR} from '../../dom-contract'
import {alphaOf, FLIGHT_MS, mountGhost, mountSlab, morphProgress, riseProgress, snapshotComposer, snapshotSlab} from './send-morph'
import type {HoldFrame, Morph} from './send-morph'
import {isComposerSubmitButton, isComposerSubmitEnter} from './submit-gesture'

/** 挂在回显行上的标记：有它，那一行就先藏着。规则在 `send-flight-styles.ts`，两边必须一字不差。 */
export const FLYING_ATTRIBUTE = 'data-chat-ux-send-flight'

/** dsh 0.4.1-alpha.2 的展开输入框标记：在时普通 Enter 只换行。 */
const COMPOSER_EXPANDED_ATTRIBUTE = 'data-composer-expanded'

/**
 * 替身挂上之后等回显的上限（毫秒）。
 *
 * 超过就把替身撤掉、把卡片还给读者。正常提交到回显是 79 到 116 ms，留到 500 是给网络与一次重排的
 * 余量；排队那种「这条消息压根不会出现在聊天流里」的提交，最坏就是卡片消失这 500 ms。
 */
const HOLD_MS = 500

/**
 * 位移上限的兜底值：一屏比它窄时按它算（见 `sameScreen`）。
 *
 * 聊天列的横向距离天生接近 900px，纵向又随窗口高度增长，不能用一个固定的像素上限判断要不要飞。
 */
const FLIGHT_LIMIT_FLOOR_PX = 900

/** 兜底比飞行本身多留一点：定时器在后台被节流，也要赶在读者切回来之前把消息放出来。 */
const RESCUE_MARGIN_MS = 400

/** 只认聊天流里的回显：排队的那条落在队列坞里，飞过去是另一种转场，本期不做。 */
const ECHO_SELECTOR = CHAT_FLOW_SELECTOR + ' ' + SUBMISSION_ECHO_SELECTOR

/** 已经落定的用户行。它和回显行是同一个组件的两副面孔，结构差一层。 */
const USER_ROW_SELECTOR = CHAT_FLOW_SELECTOR + ' [data-chat-flow-kind="user"]'

/** 飞行期间要认的两种行，合成一句查：正式的用户行，以及它前面那条回显。 */
const ROW_SELECTOR = USER_ROW_SELECTOR + ', ' + ECHO_SELECTOR

/**
 * 给整页装上发送气泡的起飞。
 */
export function installSendFlight(readEnabled: () => boolean): () => void {
    // 读者的系统偏好说了先。dsh 自己在滚动那一侧也是这么办的（`use-scroll-follow.ts` 的 `toBottom`）。
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {
    }

    const motionScope = motion.createScope("send-flight", "interaction")
    /** 最近一次抓到的草稿起点。 */
    let origin: Draft | null = null
    /** 已经认过的回显行。安装时先把页面里躺着的那些认下来——恢复会话时它们也在。 */
    const handled = new WeakSet<Element>()
    /** 正在飞的那一段。读者连发时，最后一段说了算。 */
    let flight: Flight | null = null
    /** 定时器兜底。 */
    let rescue = 0
    /** 替身挂着等回显的超时。 */
    let holdTimer = 0

    for (const echo of document.querySelectorAll(ECHO_SELECTOR)) handled.add(echo)

    /**
     * 飞行期间盯行：回显被正式那一行换掉，是唯一一件要当场知道的事。
     *
     * 它在本帧渲染**之前**回调，所以同步认一次就够；但只在真有行进出时才认——预筛只看增删节点
     * **自己**，两个属性都挂在行元素身上，认行不必往下找子树。
     */
    const rowWatcher = new MutationObserver((records) => {
        const activeFlight = flight
        if (activeFlight === null || !touchesUserRow(records)) return
        const row = currentRow(activeFlight.previous)
        if (row === null || row === activeFlight.hidden) return
        activeFlight.hidden?.removeAttribute(FLYING_ATTRIBUTE)
        row.setAttribute(FLYING_ATTRIBUTE, '')
        activeFlight.hidden = row
        // 在绘制前藏好新行；落点统一由 tick 量，避免同一帧在这里再强制布局。
        activeFlight.bubble = findBubble(row)
    })

    /** 落定：先把真实行放出来，再扔掉替身。顺序反了会闪一下空白。 */
    const settle = (): void => {
        const activeFlight = flight
        if (activeFlight === null) return
        flight = null
        activeFlight.resume?.()
        rowWatcher.disconnect()
        window.clearTimeout(rescue)
        rescue = 0
        activeFlight.hidden?.removeAttribute(FLYING_ATTRIBUTE)
        // **先让替身从文档里消失，再取消动画**，不能反过来。取消会让光晕回到「还没动过」的尺寸（整张
        // 输入卡片那么大），而光晕那条把 scale 与 opacity 合在一起，是**可合成**的动画——取消要经合成器，
        // 节点移除也要经合成器，两者顺序一错就会多画一帧：读者看到的是「宽度被瞬间拉长又闪回」。
        // 节点一离开文档，它身上的动画随之失效，下面那次 cancel 只是显式清掉引用。
        activeFlight.morph.wrapper.remove()
        for (const animation of activeFlight.morph.animations) animation.cancel()
    }

    /** 这一下飞不起来：把替身拆掉。输入卡片一直没藏过，不用还。 */
    const dropHold = (draft: Draft): void => {
        draft.resume?.()
        draft.wrapper.remove()
    }

    /**
     * 撤回还挂着的替身。
     *
     * 没等到回显（超时、认不到、跨屏、或者上一段还挂着又来了一次）时走这里。**先移除替身再放出卡片**，
     * 反过来会让两份内容在同一帧里同时画着。
     */
    const releaseHold = (): void => {
        const draft = origin
        if (draft === null) return
        origin = null
        window.clearTimeout(holdTimer)
        holdTimer = 0
        echoWatcher.disconnect()
        dropHold(draft)
    }

    /**
     * 帧里三件事：认出「形变段走完了」并把壳归一、补一次终点的移动、约下一帧。
     * 认行交给上面那个 observer——它不是每帧都有新答案的事。
     *
     * **位移与形状都不在这里写**：两条关键帧同一条时间轴，dsh 占住主线程时它们照样一起走，右边缘
     * 始终在起点和终点之间。若把形状留在主线程，卡顿时未收窄的卡片会先飞到终点。
     *
     * 帧里剩下的两件都是主线程的事：`compact` 是一次性的样式写、`followTarget` 读的是当前布局。
     */
    const tick = (): void => {
        const activeFlight = flight
        if (activeFlight === null) return
        activeFlight.morph.alignStart()
        const u = activeFlight.morph.progress()
        if (u >= 1) {
            // 走完了：把壳按最后一格归一，然后停掉这条链。**落定不在这里做**——动画自己的 `finished`
            // 比这一帧早知道结果，主线程被长任务占住时也不会让替身停在终态上多停一格（见 `startFlight`）。
            activeFlight.morph.compact(1)
            return
        }
        if (u > 0) followTarget(activeFlight, u)
        activeFlight.morph.compact(u)
        motionScope.schedule(tick, "update")
    }

    /** 起一段飞行：把落点、采样、字层与动画补上，然后起跑。 */
    const startFlight = (echo: HTMLElement, draft: Draft): void => {
        // 上一段还在飞就先收掉它。不收的话旧替身会永远留在页面上（连发一次多一个幽灵），旧的那条真实行
        // 也永远带着「先藏起来」的标记——读者再也看不见那条消息。读者连发时「最后一段说了算」，这一步就是它。
        settle()
        const bubble = findBubble(echo)
        if (bubble === null) {
            dropHold(draft)
            return
        }
        const box = bubble.getBoundingClientRect()
        // 起点是替身挂上那一刻卡片的位置：它已经在屏幕上停在那了，这里只判它还能不能飞到终点。
        const startAt = draft.origin
        const onSameScreen = sameScreen(startAt.left, box.left, window.innerWidth)
            && sameScreen(startAt.top, box.top, window.innerHeight)
        if (!onSameScreen) {
            dropHold(draft)
            return
        }
        const morph = draft.launch(bubble, box)
        if (morph === null) {
            dropHold(draft)
            return
        }
        // **只藏回显行。** 输入卡片不藏：它一直在读者眼皮底下，气泡就是从它上面升起来的。
        echo.setAttribute(FLYING_ATTRIBUTE, '')
        flight = {
            morph,
            resume: draft.resume,
            targetAt: {left: box.left, top: box.top},
            shiftedX: 0,
            shiftedY: 0,
            previous: lastUserRow(),
            hidden: echo,
            bubble,
        }
        rowWatcher.observe(document.body, {childList: true, subtree: true})
        rescue = window.setTimeout(settle, FLIGHT_MS + RESCUE_MARGIN_MS)
        // 续聊沿用短暂的装饰让位。首发从提交起已暂停后台工作，直到实际落地才恢复。
        if (!draft.resume) motion.deferDecorations(80)
        motionScope.schedule(tick, "update")
        // 落定交给位移那条动画自己。连发时 `flight` 已经换成新的一段，旧的那一轮比对不上、自然不落。
        morph.finished.then(() => {
            if (flight?.morph === morph) settle()
        })
    }

    /**
     * 等这一次提交的回显。
     *
     * 替身已经挂在页面上了（见 `captureOrigin`），这里只认新冒出来的回显；超时由挂替身时设的那个
     * 定时器兜底，不再在这里判时间。
     */
    const echoWatcher = new MutationObserver(() => {
        const draft = origin
        if (draft === null) {
            echoWatcher.disconnect()
            return
        }
        const echo = takeFreshEcho(handled)
        if (echo === null) return
        origin = null
        window.clearTimeout(holdTimer)
        holdTimer = 0
        echoWatcher.disconnect()
        try {
            startFlight(echo, draft)
        } catch (error) {
            // 时间轴创建失败时还没有落地回调，仍需放出真实消息并恢复队列。
            settle()
            dropHold(draft)
            echo.removeAttribute(FLYING_ATTRIBUTE)
            throw error
        }
    })

    /**
     * 挂上这一次的替身：色块（默认），或者整张卡片的克隆。
     *
     * 色块那条只量两次矩形、读几次样式，不克隆任何东西——提交那一帧主线程本来就被 dsh 占着，
     * 一次整卡克隆加一次子树布局量在这里是要还的（见 `SlabSnapshot`）。
     */
    const mountDraft = (input: HTMLElement, card: HTMLElement): HoldFrame | null => {
        if (readSlab()) {
            const slab = snapshotSlab(input, card)
            return slab === null ? null : mountSlab(slab, slab.box)
        }
        const snapshot = snapshotComposer(input, card)
        return snapshot === null ? null : mountGhost(snapshot, snapshot.box)
    }

    /** 抓一次草稿起点：挂上替身。抓不到就当这一下不是提交——不动手永远安全。 */
    const captureOrigin = (card: Element): void => {
        if (!readEnabled() || !(card instanceof HTMLElement)) return
        const input = card.querySelector(COMPOSER_INPUT_SELECTOR)
        if (!(input instanceof HTMLElement)) return
        // 空草稿不会提交出一条消息；量它只是白花一次快照。
        if ((input.textContent ?? '').trim() === '') return
        // 上一段还挂着（连按两次回车，或者上一次没等到回显）：先收掉再挂新的。**要在量快照之前**：
        // 收掉的那一份正盖在卡片上，留着它量到的是叠了两层的样子。
        releaseHold()
        const frame = mountDraft(input, card)
        if (frame === null) return
        origin = card.closest(HERO_CONVERSATION_SELECTOR)
            ? {...frame, resume: motion.pauseBackground()} : frame
        holdTimer = window.setTimeout(releaseHold, HOLD_MS)
        echoWatcher.observe(document.body, {childList: true, subtree: true})
    }

    /**
     * 提交的两条手动路径：输入框里按 Enter，和点主发送按钮。两个都早于 React 清空草稿，所以起点量得到。
     * 按键按 dsh 的规则区分：展开态普通 Enter 换行、Ctrl/Cmd+Enter 发送，收起态两种 Enter 都发送；
     * 非输入框焦点、IME、长按重复和展开开关都不碰快照。是不是真提交仍看回显。
     */
    const onKeyDown = (event: KeyboardEvent): void => {
        if (!(event.target instanceof Element)) return
        const input = event.target.closest(COMPOSER_INPUT_SELECTOR)
        if (input === null) return
        const card = input.closest(COMPOSER_CARD_SELECTOR)
        if (card === null) return
        if (!isComposerSubmitEnter(event, card.hasAttribute(COMPOSER_EXPANDED_ATTRIBUTE))) return
        captureOrigin(card)
    }

    const onClick = (event: MouseEvent): void => {
        if (!(event.target instanceof Element)) return
        const card = event.target.closest(COMPOSER_CARD_SELECTOR)
        if (card === null) return
        const button = event.target.closest("button")
        if (button === null || button.closest(COMPOSER_CARD_SELECTOR) !== card) return
        if (!isComposerSubmitButton(button)) return
        captureOrigin(card)
    }

    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('click', onClick, true)

    return () => {
        motionScope.dispose()
        document.removeEventListener('keydown', onKeyDown, true)
        document.removeEventListener('click', onClick, true)
        releaseHold()
        rowWatcher.disconnect()
        settle()
    }
}

interface Draft extends HoldFrame {
    readonly resume?: () => void
}

/** 一段正在飞的动画。`hidden` 会在回显被换掉时改指新来的那一行。 */
interface Flight {
    readonly morph: Morph
    readonly resume?: () => void
    /** 起飞那一刻量到的终点位置。终点之后每动一下，差值都从这里算。 */
    readonly targetAt: { readonly left: number; readonly top: number }
    /** 已经补到外层上的差值；没变就不写样式。 */
    shiftedX: number
    shiftedY: number
    /** 起飞之前聊天流里最后一条用户消息。靠它认出新来的那一行。 */
    readonly previous: HTMLElement | null
    hidden: HTMLElement | null
    /** 终点那条气泡。跟着 `hidden` 一起换；量不到时留 null，这一帧就不补。 */
    bubble: HTMLElement | null
}

/**
 * 把终点动了多少补到替身的最外层上。
 *
 * 回显换成正式行时终点会跳动。按两轴各自的进度补偿，只移动终点，不带走输入卡片处的起点。
 */
function followTarget(value: Flight, progress: number): void {
    const bubble = value.bubble
    if (bubble === null) return
    const box = bubble.getBoundingClientRect()
    // 行被摘走、新的还没挂上时，量到的是一个已经不在文档里的盒子（全 0）。停住不补，
    // 比把替身甩到左上角强——下一帧 observer 认到新行就接上了。
    if (box.width === 0) return
    const shiftX = (box.left - value.targetAt.left) * morphProgress(progress)
    const shiftY = (box.top - value.targetAt.top) * riseProgress(progress)
    if (shiftX === value.shiftedX && shiftY === value.shiftedY) return
    value.shiftedX = shiftX
    value.shiftedY = shiftY
    value.morph.wrapper.style.transform = 'translate(' + shiftX + 'px, ' + shiftY + 'px)'
}

/**
 * 取一条还没认过的回显行。
 *
 * 一批里只认最新的一条（`querySelectorAll` 是文档序），其余的也一并记下——否则它们会在后面的帧
 * 里被当成新的，跟着再飞一次。
 */
function takeFreshEcho(handled: WeakSet<Element>): HTMLElement | null {
    const fresh: Element[] = []
    for (const echo of document.querySelectorAll(ECHO_SELECTOR)) {
        if (!handled.has(echo)) fresh.push(echo)
    }
    if (fresh.length === 0) return null
    for (const echo of fresh) handled.add(echo)
    const latest = fresh.at(-1)
    return latest instanceof HTMLElement ? latest : null
}

/** 此刻该藏的那一条：回显还在就是它，回显被换掉之后就是正式那一行。 */
function currentRow(previous: HTMLElement | null): HTMLElement | null {
    const echo = document.querySelector(ECHO_SELECTOR)
    if (echo instanceof HTMLElement && echo !== previous) return echo
    const row = lastUserRow()
    return row === previous ? null : row
}

/** 聊天流里最后一条用户行。 */
function lastUserRow(): HTMLElement | null {
    const rows = document.querySelectorAll(USER_ROW_SELECTOR)
    const last = rows.item(rows.length - 1)
    return last instanceof HTMLElement ? last : null
}

/**
 * 一行用户消息里真正画了底色的那一个元素，也就是气泡。
 *
 * 不能认死层数：回显行自己就是气泡那一行（`data-submission-echo` 挂在 `.userRow` 上），而正式行
 * 外面还套着一层流块容器——两边的深度差一层。所以从这一行往下按层找，谁先画了底色就是谁；附件行
 * 与引用摘要都没有底色，会被跳过。0.4.1-alpha.2 的 fit 气泡把底色挪进内层，透明外层同样跳过，
 * 落在真正画了底色的那块上。
 */
function findBubble(row: HTMLElement): HTMLElement | null {
    const queue: Element[] = Array.from(row.children)
    while (queue.length > 0) {
        const node = queue.shift()
        if (node === undefined) break
        if (node instanceof HTMLElement && alphaOf(getComputedStyle(node).backgroundColor) > 0) return node
        for (const child of node.children) queue.push(child)
    }
    return null
}

/**
 * 这一批 DOM 变化里有没有碰用户行或回显行。
 *
 * 只看增删节点**自己**：两个属性都挂在行元素身上，认行不必往下找子树——长会话里往下找一次
 * 就是几千个节点。
 */
function touchesUserRow(records: MutationRecord[]): boolean {
    for (const record of records) {
        for (const node of record.addedNodes) {
            if (isRowNode(node)) return true
        }
        for (const node of record.removedNodes) {
            if (isRowNode(node)) return true
        }
    }
    return false
}

/** 一个节点自己、或者它带进来的那棵子树里，有没有用户行或回显行。 */
function isRowNode(node: Node): boolean {
    return node instanceof HTMLElement
        && (node.matches(ROW_SELECTOR) || node.querySelector(ROW_SELECTOR) !== null)
}

/** 色块替身的开关键：值为 `0` 时退回克隆整张卡片。 */
const SLAB_KEY = 'dsh-chat-ux:send-slab'

/** 色块替身开着没有。读不到 localStorage（隐私模式会抛）时按开着算。 */
function readSlab(): boolean {
    try {
        return window.localStorage.getItem(SLAB_KEY) !== '0'
    } catch {
        return true
    }
}

/**
 * 起终点还在同一屏里吗。
 *
 * 一屏的尺度现读视口的那一维（兜底见 `FLIGHT_LIMIT_FLOOR_PX`）：两个盒子还落在同一屏里，这段飞行
 * 就看得见；有一头已经飞出屏外，替身会消失在屏幕边上、读者只看到消息凭空出现——那就不飞。
 */
function sameScreen(start: number, end: number, viewportExtent: number): boolean {
    return Math.abs(start - end) <= Math.max(FLIGHT_LIMIT_FLOOR_PX, viewportExtent)
}
