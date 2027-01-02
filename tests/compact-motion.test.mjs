import assert from "node:assert/strict"
import test from "node:test"
import {appendedTail} from "../src/client/chat/compact/motion-text.ts"
import "./compact-source.mjs"
import {whale} from "../src/client/chat/compact/whale.ts"

const {
    COMPACT_ATTRIBUTE,
    COMPACT_COUNT_CSS,
    COMPACT_BURST_MS,
    COMPACT_GHOST_MS,
    COMPACT_KEY_ENTER_MS,
    COMPACT_KEY_LEAVE_MS,
    COMPACT_LINE_FADE_PX,
    COMPACT_LINE_TAIL_CLEARANCE_PX,
    COMPACT_MOTION_CSS,
    COMPACT_SNAP_MS,
} = await import("../src/client/chat/compact/motion-styles.ts")
const {
    createWhaleParticleModel,
    drawWhaleFrame,
    ICON_CYCLE_MS,
    ICON_COLUMNS,
    ICON_ROWS,
    ICON_HOLD_END_MS,
    ICON_PARTICLE_COUNT,
    ICON_SIZE_PX,
    ICON_SPHERE_END_MS,
    ICON_WHALE_IN_END_MS,
    ICON_WHALE_OUT_END_MS,
    resolveWhaleMotion,
} = whale

test("尾窗滑动保留滚动增量，回退和改写直接替换", () => {
    assert.equal(appendedTail("前面这一行", "前面这一行结束"), "结束")
    assert.equal(appendedTail("前面这一行超过长度", "…这一行超过长度了"), "了")
    assert.equal(appendedTail("…这一行超过长度了", "…行超过长度了🐳"), "🐳")
    assert.equal(appendedTail("…abababab", "…ababababcd"), "cd")
    assert.equal(appendedTail("…同一行", "…重新写"), undefined)
    assert.equal(appendedTail("回退", "回"), undefined)
})

function drawAt(model, elapsedMs, reducedMotion = false) {
    const snapshot = {clearCount: 0, arcs: [], fills: 0, alphas: []}
    const context = {
        globalAlpha: 1,
        clearRect() {
            snapshot.clearCount += 1
        },
        beginPath() {},
        arc(x, y, radius) {
            snapshot.arcs.push({x, y, radius})
        },
        fill(...args) {
            snapshot.fills += 1
            snapshot.alphas.push(this.globalAlpha)
            assert.equal(args.length, 0, "不应出现实心路径填充")
        },
    }
    drawWhaleFrame(context, model, elapsedMs, reducedMotion)
    snapshot.finalAlpha = context.globalAlpha
    return snapshot
}

test("圆点勾出鲸鱼双尾、背鳍和腹线，留白不等距成网", () => {
    const model = createWhaleParticleModel()
    const {arcs} = drawAt(model, 0, true)
    const main = arcs.filter(dot => dot.radius >= 0.5)
    assert.equal(main.length, 32)
    assert.ok(arcs.length < ICON_PARTICLE_COUNT)
    const distance = (x, y, dots = arcs) => Math.min(...dots.map(dot => Math.hypot(dot.x - x, dot.y - y)))
    assert.ok(main.some(dot => Math.hypot(dot.x - 9.4, dot.y - 4) < 0.2 && dot.radius > 0.6))
    assert.ok(distance(13.6, 4, main) < 0.2 && distance(18.35, 5.1, main) < 0.2)
    assert.ok(distance(16.25, 4.5, main) > 2)
    assert.ok(arcs.every(dot => Math.hypot(dot.x - 16.25, dot.y - 4.5) - dot.radius > 1))
    assert.ok(distance(11.8, 9.8) > 1.5 && distance(5.2, 10.9) > 2.5)
    const nearest = []
    for (const dot of main) {
        const others = main.filter(other => other !== dot)
        const distances = others.map(other => Math.hypot(dot.x - other.x, dot.y - other.y))
        nearest.push(Math.min(...distances))
        assert.ok(others.every((other, i) => distances[i] - dot.radius - other.radius > 0.65))
    }
    assert.ok(Math.max(...nearest) < 2.6)
    assert.ok(Math.max(...nearest) - Math.min(...nearest) > 0.3)
})

test("背鳍前后和左尾瓣内外都有细点，分叉留空，点之间不贴边", () => {
    const {arcs, alphas} = drawAt(createWhaleParticleModel(), 0, true)
    const accents = arcs.slice(32)
    const tail = accents.filter(dot => dot.x > 13 && dot.y < 7)
    assert.equal(tail.length, 3)
    const outer = tail.filter(dot => dot.x < 13.55 || dot.x > 17.5)
    assert.ok(outer.some(dot => dot.x < 13.55) && outer.some(dot => dot.x > 17.5))
    assert.ok(outer.every(dot => dot.radius > 0.4 && dot.radius < 0.45))
    assert.ok(tail.some(dot => dot.x > 14 && dot.x < 15 && dot.y < 5.5 && dot.radius < 0.4))
    const body = accents.filter(dot => !tail.includes(dot))
    assert.equal(body.length, 7)
    const dorsal = body.filter(dot => dot.x > 7 && dot.x < 10 && dot.y < 5.6)
    assert.ok(dorsal.some(dot => dot.x < 9) && dorsal.some(dot => dot.x > 9.5))
    assert.equal(body.filter(dot => dot.x > 13 && dot.y > 15).length, 1)
    assert.ok(body.every(dot => dot.radius > 0.3 && dot.radius < 0.4))
    assert.ok(alphas.slice(32).every(alpha => alpha > 0.8 && alpha < 0.95))
    for (const dot of accents) {
        assert.ok(arcs.every(other => other === dot ||
            Math.hypot(dot.x - other.x, dot.y - other.y) - dot.radius - other.radius > 0.45))
    }
})

test("球面保留原有的明暗两层，亮点优先对应鲸鱼落点", () => {
    const model = createWhaleParticleModel()
    assert.equal(model.size, 20)
    assert.equal(ICON_SIZE_PX, model.size * 1.25)
    assert.equal(whale.CELL_SIZE, model.size * whale.RASTER_SCALE)
    assert.equal(whale.CELL_SIZE, 2 * ICON_SIZE_PX)
    assert.equal(model.count, ICON_PARTICLE_COUNT)
    assert.equal(model.targetCount, 42)
    const sphere = drawAt(model, 0)
    assert.equal(sphere.alphas.filter(alpha => alpha > 0.3).length, 36)
    for (let index = 0; index < model.count; index += 1) {
        const length = Math.hypot(model.sphereX[index], model.sphereY[index], model.sphereZ[index])
        assert.ok(Math.abs(length - 1) < 0.001)
        assert.ok(model.arc[index] > 0)
        assert.ok(model.arc[index] <= 0.551)
    }
})

test("八秒循环依次经过球面、聚合、停驻、散开，并在首尾连续", () => {
    assert.equal(ICON_SIZE_PX, 25)
    assert.equal(ICON_CYCLE_MS, 8000)
    assert.equal(ICON_COLUMNS * ICON_ROWS, ICON_CYCLE_MS * 60 / 1000)
    assert.deepEqual(resolveWhaleMotion(0), {sphereAngle: 0, phase: "sphere", phaseProgress: 0})
    assert.equal(resolveWhaleMotion(ICON_SPHERE_END_MS - 1).phase, "sphere")
    assert.equal(resolveWhaleMotion(ICON_SPHERE_END_MS).phase, "in")
    assert.equal(resolveWhaleMotion(ICON_SPHERE_END_MS).phaseProgress, 0)
    assert.equal(resolveWhaleMotion((ICON_SPHERE_END_MS + ICON_WHALE_IN_END_MS) / 2).phaseProgress, 0.5)
    assert.equal(resolveWhaleMotion(ICON_WHALE_IN_END_MS).phase, "hold")
    assert.equal(resolveWhaleMotion(ICON_WHALE_IN_END_MS).phaseProgress, 0)
    assert.equal(resolveWhaleMotion((ICON_WHALE_IN_END_MS + ICON_HOLD_END_MS) / 2).phaseProgress, 0.5)
    assert.equal(resolveWhaleMotion(ICON_HOLD_END_MS).phase, "out")
    assert.equal(resolveWhaleMotion(ICON_HOLD_END_MS).phaseProgress, 0)
    assert.equal(resolveWhaleMotion((ICON_HOLD_END_MS + ICON_WHALE_OUT_END_MS) / 2).phaseProgress, 0.5)
    assert.equal(resolveWhaleMotion(ICON_WHALE_OUT_END_MS).phase, "sphere")
    assert.equal(resolveWhaleMotion(ICON_CYCLE_MS - 1).phase, "sphere")
    const start = resolveWhaleMotion(0)
    const end = resolveWhaleMotion(ICON_CYCLE_MS - 0.001)
    assert.ok(Math.abs(end.sphereAngle - Math.PI * 4) < 0.001)
    assert.deepEqual(resolveWhaleMotion(ICON_CYCLE_MS), start)
    assert.deepEqual(resolveWhaleMotion(ICON_CYCLE_MS + 1234), resolveWhaleMotion(1234))
})

test("每帧是真实粒子位移而不是交叉淡入，停驻有轻微呼吸，减弱动态停在同一鲸鱼上", () => {
    const model = createWhaleParticleModel()

    const sphereFrame = drawAt(model, 0)
    assert.equal(sphereFrame.clearCount, 1)
    assert.equal(sphereFrame.fills, ICON_PARTICLE_COUNT)
    assert.equal(sphereFrame.arcs.length, ICON_PARTICLE_COUNT)
    assert.equal(sphereFrame.finalAlpha, 1)
    for (const arc of sphereFrame.arcs) {
        assert.ok(Number.isFinite(arc.x) && Number.isFinite(arc.y) && Number.isFinite(arc.radius))
        assert.ok(arc.x > 2 && arc.x < 18 && arc.y > 2 && arc.y < 18)
    }

    const arriving = drawAt(model, ICON_WHALE_IN_END_MS)
    assert.equal(arriving.fills, model.targetCount)
    for (let index = 0; index < model.targetCount; index += 1) {
        assert.ok(Math.abs(arriving.arcs[index].x - model.targetX[index]) < 0.001)
        assert.ok(Math.abs(arriving.arcs[index].y - model.targetY[index]) < 0.001)
    }

    const midFrame = drawAt(model, (ICON_SPHERE_END_MS + ICON_WHALE_IN_END_MS) / 2)
    const movedAwayFromTarget = midFrame.arcs.filter((arc, index) => (
        Math.hypot(arc.x - model.targetX[index], arc.y - model.targetY[index]) > 0.5
    )).length
    assert.ok(movedAwayFromTarget > ICON_PARTICLE_COUNT / 2)
    assert.equal(midFrame.fills, ICON_PARTICLE_COUNT)
    const nextMoment = drawAt(model, (ICON_SPHERE_END_MS + ICON_WHALE_IN_END_MS) / 2 + 30)
    assert.notDeepEqual(nextMoment.arcs, midFrame.arcs)

    const holdStart = drawAt(model, ICON_WHALE_IN_END_MS)
    const holdMiddle = drawAt(model, (ICON_WHALE_IN_END_MS + ICON_HOLD_END_MS) / 2)
    const holdOffsets = holdMiddle.arcs.map((arc, index) => (
        Math.hypot(arc.x - holdStart.arcs[index].x, arc.y - holdStart.arcs[index].y)
    ))
    assert.ok(Math.max(...holdOffsets) > 0.03)
    assert.ok(Math.max(...holdOffsets) < 0.2)
    assert.ok(holdMiddle.alphas.every(alpha => alpha >= 0 && alpha <= 1))
    assert.ok(holdMiddle.arcs.every(arc => arc.radius > 0))

    const staticAtZero = drawAt(model, 0, true)
    const staticLater = drawAt(model, 4200, true)
    assert.deepEqual(staticAtZero.arcs, staticLater.arcs)
    assert.equal(staticAtZero.fills, model.targetCount)
    assert.deepEqual(staticAtZero, arriving)
})

test("鲸鱼主点比球面更粗，留出清晰空隙，停驻和减弱动态时粗细一致", () => {
    const model = createWhaleParticleModel()
    const radii = (time, reduced = false) => drawAt(model, time, reduced).arcs.map(dot => dot.radius)
    const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length
    const sphere = radii(0)
    const whale = radii(ICON_WHALE_IN_END_MS)
    const main = whale.slice(0, 32)
    assert.ok(Math.abs(mean(sphere) - 0.575) < 0.005)
    assert.ok(mean(main) - mean(sphere) > 0.025)
    assert.deepEqual([...new Set(main)].map(r => r.toFixed(2)).sort(), ["0.53", "0.58", "0.64"])
    const mainAlphas = drawAt(model, ICON_WHALE_IN_END_MS).alphas.slice(0, 32)
    assert.ok(mainAlphas.every(alpha => alpha >= 0.9 && alpha <= 1))
    assert.ok(Math.max(...mainAlphas) - Math.min(...mainAlphas) > 0.05)
    assert.deepEqual(radii((ICON_WHALE_IN_END_MS + ICON_HOLD_END_MS) / 2), whale)
    assert.deepEqual(radii(0, true), whale)
})

test("全周期每一帧都由粒子组成，聚合、停驻、散开和循环接缝无位置、粗细或亮度跳变", () => {
    const model = createWhaleParticleModel()
    const frames = ICON_COLUMNS * ICON_ROWS
    let last = drawAt(model, 0)
    for (let frame = 1; frame <= frames; frame++) {
        const time = frame * ICON_CYCLE_MS / frames
        const current = drawAt(model, time)
        const settled = time >= ICON_WHALE_IN_END_MS && time <= ICON_HOLD_END_MS
        assert.equal(current.fills, settled ? model.targetCount : ICON_PARTICLE_COUNT)
        assert.equal(current.arcs.length, current.fills)
        for (let index = 0; index < ICON_PARTICLE_COUNT; index++) {
            const alpha = current.alphas[index] ?? 0
            const prevAlpha = last.alphas[index] ?? 0
            assert.ok(Math.abs(alpha - prevAlpha) < 0.03, `亮度突变：${frame}/${index}`)
            const dot = current.arcs[index]
            if (!dot) continue
            assert.ok(dot.radius <= 0.69 && dot.x > dot.radius && dot.x < model.size - dot.radius)
            assert.ok(dot.y > dot.radius && dot.y < model.size - dot.radius)
            const prev = last.arcs[index]
            if (!prev) continue
            assert.ok(Math.hypot(prev.x - dot.x, prev.y - dot.y) < 0.5, `粒子位置突变：${frame}/${index}`)
            assert.ok(Math.abs(prev.radius - dot.radius) < 0.005, `粒径突变：${frame}/${index}`)
        }
        last = current
    }
    assert.deepEqual(last, drawAt(model, 0))
})

test("两轴分步位移共享八秒周期，滚出视口可暂停，思考行单独降级为辅助文字", () => {
    assert.ok(COMPACT_MOTION_CSS.includes(`compact-x ${ICON_CYCLE_MS / ICON_ROWS}ms steps(${ICON_COLUMNS}, end)`))
    assert.ok(COMPACT_MOTION_CSS.includes(`compact-y ${ICON_CYCLE_MS}ms steps(${ICON_ROWS}, end)`))
    assert.ok(COMPACT_MOTION_CSS.includes("animation-play-state: paused"))
    assert.ok(COMPACT_MOTION_CSS.includes("translate3d(-100%, 0, 0)"))
    assert.ok(COMPACT_MOTION_CSS.includes("translate3d(0, -100%, 0)"))
    assert.ok(COMPACT_MOTION_CSS.includes(`[${COMPACT_ATTRIBUTE.thinking}]`))
    assert.ok(COMPACT_MOTION_CSS.includes("var(--dsw-static-deepseek-450, rgb(86, 134, 254))"))
    assert.ok(COMPACT_MOTION_CSS.includes("var(--dsw-static-deepseek-400, rgb(122, 170, 255))"))
    assert.ok(COMPACT_MOTION_CSS.includes(":host-context(body[data-ds-dark-theme])"))
    assert.ok(COMPACT_MOTION_CSS.includes("--dsh-chat-ux-compact-glow: rgb(86 134 254 / 50%)"))
    assert.ok(COMPACT_MOTION_CSS.includes("drop-shadow(0 0 1px var(--dsh-chat-ux-compact-glow))"))
    assert.ok(COMPACT_MOTION_CSS.includes("drop-shadow(0 0 3px var(--dsh-chat-ux-compact-glow))"))
    assert.ok(COMPACT_MOTION_CSS.includes("--dsw-alias-label-tertiary"))
    assert.doesNotMatch(COMPACT_MOTION_CSS, /font-size:|--dsw-alias-label-secondary/)
    assert.doesNotMatch(COMPACT_MOTION_CSS, /opacity:|compact-chunk|background-position/)
})

test("脚本和文件读数随标题退场，不重播数字轮，按文件编辑字号和行高落定", () => {
    assert.ok(COMPACT_COUNT_CSS.includes(`[${COMPACT_ATTRIBUTE.ghost}] .dsh-chat-ux-reel-cell { animation: none; }`))
    assert.ok(COMPACT_COUNT_CSS.includes(`[${COMPACT_ATTRIBUTE.ghost}] .dsh-chat-ux-reel-was { display: none; }`))
    assert.ok(COMPACT_COUNT_CSS.includes("font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 2px)"))
    assert.ok(COMPACT_COUNT_CSS.includes("@keyframes dsh-chat-ux-reel-in"))
    assert.ok(COMPACT_COUNT_CSS.includes("--dsh-chat-ux-reel-cell: calc(24px + var(--dsh-content-font-delta, 0px))"))
    assert.ok(COMPACT_COUNT_CSS.includes("font-size: inherit"))
    assert.ok(COMPACT_COUNT_CSS.includes("transform: none"))
})

test("单行动效样式只在溢出时遮罩，并保留最新字清晰区与减弱动态降级", () => {
    assert.ok(COMPACT_MOTION_CSS.includes(`[${COMPACT_ATTRIBUTE.line}][${COMPACT_ATTRIBUTE.overflow}="true"]`))
    assert.ok(COMPACT_MOTION_CSS.includes("mask-image: linear-gradient"))
    assert.ok(COMPACT_MOTION_CSS.includes("white-space: nowrap"))
    assert.ok(COMPACT_MOTION_CSS.includes("overflow: hidden"))
    assert.ok(COMPACT_MOTION_CSS.includes("min-width: 0"))
    assert.ok(COMPACT_MOTION_CSS.includes("flex: 1 1 0%"))
    assert.ok(COMPACT_MOTION_CSS.includes(`width: ${ICON_SIZE_PX}px`))
    assert.ok(COMPACT_MOTION_CSS.includes(`height: ${ICON_SIZE_PX}px`))
    assert.ok(COMPACT_MOTION_CSS.includes("transition: transform 180ms"))
    assert.ok(COMPACT_MOTION_CSS.includes("translateX(0px)"))
    assert.ok(COMPACT_LINE_TAIL_CLEARANCE_PX > COMPACT_LINE_FADE_PX)

    const reducedAt = COMPACT_MOTION_CSS.indexOf("@media (prefers-reduced-motion: reduce)")
    assert.ok(reducedAt > 0)
    const reducedCss = COMPACT_MOTION_CSS.slice(reducedAt)
    assert.ok(reducedCss.includes("transition: none"))
    assert.ok(reducedCss.includes("animation: none"))
    assert.ok(reducedCss.includes("display: none"))

    assert.equal(COMPACT_KEY_ENTER_MS, 200)
    assert.ok(COMPACT_KEY_LEAVE_MS > 0 && COMPACT_KEY_LEAVE_MS < COMPACT_GHOST_MS)
    assert.ok(COMPACT_SNAP_MS >= COMPACT_KEY_ENTER_MS)
    assert.ok(COMPACT_BURST_MS > 0 && COMPACT_BURST_MS < COMPACT_KEY_ENTER_MS)
})

test("动效样式全部按属性前缀隔离，关键帧和变量也带自己的前缀", () => {
    const stripped = COMPACT_MOTION_CSS.replace(/\/\*[\s\S]*?\*\//g, "")
    const prefix = "[data-chat-ux-compact-"
    const darkPrefix = ":host-context(body[data-ds-dark-theme]) [data-chat-ux-compact-"
    for (const match of stripped.matchAll(/(?:^|\n)\s*([^{}@\n][^{}]*?)\s*\{/g)) {
        const rawSelector = match[1].trim()
        if (/^(from|to|\d+%)$/.test(rawSelector)) continue
        for (const selector of rawSelector.split(",").map(part => part.trim())) {
            if (selector === "") continue
            assert.ok(selector.startsWith(prefix) || selector.startsWith(darkPrefix), `选择器未隔离: ${selector}`)
        }
    }
    for (const match of stripped.matchAll(/@keyframes\s+([\w-]+)/g)) {
        assert.ok(match[1].startsWith("dsh-chat-ux-compact-"))
    }
    for (const match of stripped.matchAll(/--([\w-]+)\s*:/g)) {
        assert.ok(match[1].startsWith("dsh-chat-ux-compact-") || match[1].startsWith("dsw-") || match[1].startsWith("ds-"), `变量未隔离: ${match[1]}`)
    }
})
