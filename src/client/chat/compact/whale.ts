/** 两种形态独立布点；动画和减弱动态共用同一套鲸鱼落点。 */
export interface WhaleParticleModel {
    readonly size: number;
    readonly count: number;
    readonly targetCount: number;
    readonly sphereX: Float32Array;
    readonly sphereY: Float32Array;
    readonly sphereZ: Float32Array;
    readonly targetX: Float32Array;
    readonly targetRadius: Float32Array;
    readonly targetY: Float32Array;
    readonly delay: Float32Array;
    readonly arc: Float32Array;
    readonly arcSign: Float32Array;
}

export interface WhaleMotionFrame {
    readonly sphereAngle: number;
    readonly phase: "sphere" | "in" | "hold" | "out";
    readonly phaseProgress: number;
}

// 加载器只提供单文件客户端。此函数会原样交给 Worker，不能捕获模块变量或外部依赖。
export function createWhaleRenderer() {
    // 保持原始点位和轨迹的坐标系不变，图集与静帧均按显示尺寸的两倍采样。
    const MODEL_SIZE = 20
    const ICON_SIZE_PX = MODEL_SIZE * 1.25
    const CELL_SIZE = ICON_SIZE_PX * 2
    const RASTER_SCALE = CELL_SIZE / MODEL_SIZE
    const ICON_CYCLE_MS = 8000
    const ICON_COLUMNS = 24
    const ICON_ROWS = 20
    const ICON_PARTICLE_COUNT = 72
    const ICON_SPHERE_END_MS = 3600
    const ICON_WHALE_IN_END_MS = 5200
    const ICON_HOLD_END_MS = 6400
    const ICON_WHALE_OUT_END_MS = 7950
    const STATIC_WHALE_FRAME: WhaleMotionFrame = {sphereAngle: 0, phase: "hold", phaseProgress: 0}
    const TAU = Math.PI * 2
    const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
    const SPHERE_RADIUS_PX = 7.2
    const SPHERE_TILT = -0.34
    const MORPH_STAGGER = 0.065

    // 圆心沿鲸鱼的轮廓弧线分布，腹部、眼睛和尾鳍之间不填点。第三项只用于收细尖端和内点。
    const points: [number, number, number?][] = [
        // 鲸额沿下颌转入腹线
        [1.55, 8.72], [1.78, 11.06], [2.84, 13.12], [4.5, 14.82], [6.66, 15.85], [9.04, 16.1], [11.25, 15.6],
        // 头顶、背鳍到尾柄上缘
        [2.4, 6.54], [4.34, 5.1], [6.72, 4.79], [9.55, 4.03], [11.07, 6.06], [12.55, 7.5], [14.76, 8.21],
        // 向上分开的两片尾鳍
        [13.55, 4.01, 0.58], [14.49, 6.26], [16.43, 6.63], [18.36, 5.08, 0.58],
        // 后缘和胸鳍
        [14.84, 10.54], [13.81, 12.45], [12.93, 14.46], [15.15, 14.94, 0.53],
        // 嘴角上缘与腹部缺口
        [4.1, 7.52, 0.58], [6.36, 8.15, 0.58], [8.2, 9.53], [9.6, 11.53], [10.87, 13.35], [6.86, 13.24, 0.53], [8.74, 14.02, 0.53],
        // 背部与眼睛下方的少量内点
        [8.62, 6.39, 0.58], [10.23, 7.94, 0.58], [12.05, 11.39, 0.58],
    ]
    // 细点不参与主点排序，沿用原本会淡出的粒子，不改变主点的轨迹和明暗。
    const targets = points.sort((a, b) => b[1] - a[1]).concat([
        [5.52, 6.32, 0.36], [8.45, 7.94, 0.36], [13.43, 9.04, 0.36], [12.33, 12.97, 0.36],
        // 沿两瓣外沿各补一点，撑开尾鳍，保留分叉。
        [13.19, 5.46, 0.41], [17.98, 6.62, 0.41],
        // 背鳍前缘、胸鳍下缘
        [8.23, 4.79, 0.39], [13.93, 15.52, 0.36],
        // 背鳍后缘和左尾瓣内侧
        [9.7, 5.49, 0.37], [14.81, 4.8, 0.38],
    ])

    function createWhaleParticleModel(): WhaleParticleModel {
        const size = MODEL_SIZE
        const count = ICON_PARTICLE_COUNT
        const targetCount = targets.length
        const sphereX = new Float32Array(count)
        const sphereY = new Float32Array(count)
        const sphereZ = new Float32Array(count)
        const targetX = new Float32Array(count)
        const targetY = new Float32Array(count)
        const targetRadius = new Float32Array(count)
        const delay = new Float32Array(count)
        const arc = new Float32Array(count)
        const arcSign = new Float32Array(count)
        const center = size / 2
        for (let index = 0; index < count; index += 1) {
            // 先给亮点分配落点，再从另一极依次补上暗点。球面的经纬度和每颗粒子的轨迹参数不变。
            const source = index < count / 2 ? index * 2 : (count - index) * 2 - 1
            const y = 1 - ((source + 0.5) * 2) / count
            const ringRadius = Math.sqrt(Math.max(0, 1 - y * y))
            const theta = source * GOLDEN_ANGLE
            sphereX[index] = Math.cos(theta) * ringRadius
            sphereY[index] = y
            sphereZ[index] = Math.sin(theta) * ringRadius
            // 未分到轮廓的粒子随近邻收拢后隐去，避免多颗叠亮或堆在中心。
            const target = targets[index] ?? targets[(count - 1 - index) % targetCount]
            targetX[index] = target?.[0] ?? center
            targetY[index] = target?.[1] ?? center
            targetRadius[index] = target?.[2] ?? 0.64
            delay[index] = hash01(source * 3 + 1)
            arc[index] = 0.3 + hash01(source * 5 + 2) * 0.25
            arcSign[index] = (source & 1) === 0 ? 1 : -1
        }
        return {size, count, targetCount, sphereX, sphereY, sphereZ, targetX, targetY, targetRadius, delay, arc, arcSign}
    }

    /** 把经过时间折算到 8 秒循环里的阶段。
     * @param elapsedMs - 从图标开始播放起累计的毫秒数
     * @returns 当前球面转角、阶段名和阶段内线性进度
     */
    function resolveWhaleMotion(elapsedMs: number): WhaleMotionFrame {
        const raw = Number.isFinite(elapsedMs) ? elapsedMs : 0
        const position = ((raw % ICON_CYCLE_MS) + ICON_CYCLE_MS) % ICON_CYCLE_MS
        const sphereAngle = (position / ICON_CYCLE_MS) * Math.PI * 4
        if (position < ICON_SPHERE_END_MS) {
            return {sphereAngle, phase: "sphere", phaseProgress: position / ICON_SPHERE_END_MS}
        }
        if (position < ICON_WHALE_IN_END_MS) {
            const span = ICON_WHALE_IN_END_MS - ICON_SPHERE_END_MS
            return {sphereAngle, phase: "in", phaseProgress: (position - ICON_SPHERE_END_MS) / span}
        }
        if (position < ICON_HOLD_END_MS) {
            const span = ICON_HOLD_END_MS - ICON_WHALE_IN_END_MS
            return {sphereAngle, phase: "hold", phaseProgress: (position - ICON_WHALE_IN_END_MS) / span}
        }
        if (position < ICON_WHALE_OUT_END_MS) {
            const span = ICON_WHALE_OUT_END_MS - ICON_HOLD_END_MS
            return {sphereAngle, phase: "out", phaseProgress: (position - ICON_HOLD_END_MS) / span}
        }
        return {sphereAngle, phase: "sphere", phaseProgress: 1}
    }

    function drawWhaleFrame(
        context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
        model: WhaleParticleModel,
        elapsedMs: number,
        reducedMotion = false,
    ): void {
        const frame = reducedMotion ? STATIC_WHALE_FRAME : resolveWhaleMotion(elapsedMs)
        const center = model.size / 2
        const cosAngle = Math.cos(frame.sphereAngle)
        const sinAngle = Math.sin(frame.sphereAngle)
        const tiltCos = Math.cos(SPHERE_TILT)
        const tiltSin = Math.sin(SPHERE_TILT)
        // 两端速度为零，聚合与散开沿同一条弧线，停驻时只让点阵整体轻轻浮动。
        const progress = frame.phase === "in" ? frame.phaseProgress : frame.phase === "out" ? 1 - frame.phaseProgress
            : frame.phase === "hold" ? 1 : 0
        const lift = frame.phase === "hold" ? 0.15 * Math.sin(Math.PI * frame.phaseProgress) ** 2 : 0
        context.clearRect(0, 0, model.size, model.size)
        const count = progress === 1 ? model.targetCount : model.count
        for (let index = 0; index < count; index++) {
            const sx = model.sphereX[index] ?? 0
            const sy = model.sphereY[index] ?? 0
            const sz = model.sphereZ[index] ?? 0
            const rotatedX = sx * cosAngle + sz * sinAngle
            const rotatedZ = -sx * sinAngle + sz * cosAngle
            const tiltedY = sy * tiltCos - rotatedZ * tiltSin
            const tiltedZ = sy * tiltSin + rotatedZ * tiltCos
            const sphereScreenX = center + rotatedX * SPHERE_RADIUS_PX
            const sphereScreenY = center + tiltedY * SPHERE_RADIUS_PX
            const depth = clamp01((tiltedZ + 1) / 2)
            const local = clamp01((progress - (model.delay[index] ?? 0) * MORPH_STAGGER) / (1 - MORPH_STAGGER))
            const blend = local * local * (3 - 2 * local)
            const dx = (model.targetX[index] ?? center) - sphereScreenX
            const dy = (model.targetY[index] ?? center) - sphereScreenY
            const bend = Math.sin(Math.PI * blend) * (model.arc[index] ?? 0) * (model.arcSign[index] ?? 1)
                / Math.max(3, Math.hypot(dx, dy))
            const x = sphereScreenX + dx * blend - dy * bend
            const y = sphereScreenY + dy * blend + dx * bend - lift

            const sphereRadius = 0.495 + 0.16 * depth
            const whaleRadius = model.targetRadius[index] ?? 0.64
            const radius = sphereRadius * (1 - blend) + whaleRadius * blend
            const sphereAlpha = (0.56 + 0.44 * depth) * (index < model.count / 2 ? 1 : 0.24)
            const whaleAlpha = index < points.length ? 0.95 + 0.05 * sz : index < model.targetCount ? 0.86 : 0
            context.globalAlpha = sphereAlpha * (1 - blend) + whaleAlpha * blend
            context.beginPath()
            context.arc(x, y, radius, 0, TAU)
            context.fill()
        }
        context.globalAlpha = 1
    }

    async function renderAtlas(): Promise<Blob> {
        const canvas = new OffscreenCanvas(ICON_COLUMNS * CELL_SIZE, ICON_ROWS * CELL_SIZE)
        const context = canvas.getContext("2d")
        if (!context) throw new Error("2D canvas unavailable")
        const model = createWhaleParticleModel()
        const frames = ICON_COLUMNS * ICON_ROWS
        for (let i = 0; i < frames; i++) {
            context.setTransform(RASTER_SCALE, 0, 0, RASTER_SCALE, (i % ICON_COLUMNS) * CELL_SIZE, Math.floor(i / ICON_COLUMNS) * CELL_SIZE)
            drawWhaleFrame(context, model, i * ICON_CYCLE_MS / frames)
        }
        return canvas.convertToBlob()
    }

    return {
        ICON_SIZE_PX, CELL_SIZE, RASTER_SCALE, ICON_CYCLE_MS, ICON_COLUMNS, ICON_ROWS, ICON_PARTICLE_COUNT,
        ICON_SPHERE_END_MS, ICON_WHALE_IN_END_MS, ICON_HOLD_END_MS, ICON_WHALE_OUT_END_MS,
        createWhaleParticleModel, resolveWhaleMotion, drawWhaleFrame, renderAtlas,
    }

    function hash01(seed: number): number {
        let value = Math.imul(seed + 1, 0x9e3779b1) >>> 0
        value ^= value >>> 16
        value = Math.imul(value, 0x85ebca6b) >>> 0
        value ^= value >>> 13
        value = Math.imul(value, 0xc2b2ae35) >>> 0
        value ^= value >>> 16
        return (value >>> 0) / 4294967296
    }

    function clamp01(value: number): number {
        if (value <= 0) return 0
        if (value >= 1) return 1
        return value
    }
}

export const whale = createWhaleRenderer()
