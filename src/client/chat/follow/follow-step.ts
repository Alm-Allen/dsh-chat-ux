export interface FollowPosition {
    top: number
    velocity: number
}

/** 临界阻尼的解析解。换行只改变目标，保留上帧的位置和速度（px/ms） */
export function followStep(position: FollowPosition, target: number, elapsed: number, maxTrail = MAX_TRAIL_PX): FollowPosition {
    const distance = Math.min(target - position.top, maxTrail)
    if (distance <= SNAP_PX) return {top: target, velocity: 0}

    const time = Math.min(64, Math.max(0, elapsed))
    const decay = Math.exp(-time / RESPONSE_MS)
    // 目标突然缩短时限制入射速度，保证单调贴底
    const velocity = Math.min(position.velocity, distance / RESPONSE_MS)
    const accelerationTerm = distance / RESPONSE_MS - velocity
    const remaining = (distance + accelerationTerm * time) * decay
    if (remaining <= SNAP_PX) return {top: target, velocity: 0}
    return {
        top: target - remaining,
        velocity: (velocity + accelerationTerm * time / RESPONSE_MS) * decay,
    }
}

// 普通换行约 250 ms 贴底，长工具块先跳过超出 240 px 的部分
const RESPONSE_MS = 44
const SNAP_PX = 0.5
const MAX_TRAIL_PX = 240
