export interface Character {
    stream: Element
    node: Text
    // 在文本节点里的 UTF-16 区间
    start: number
    end: number
    // 起亮时刻与绘制档位；同一个字符只会越来越亮
    born: number
    step: number
}

/** Range 使用 UTF-16 偏移，错开时间按可见字符计算，避免拆开组合字符 */
export function appendCharacters(
    activeCharacterList: Character[], stream: Element, node: Text, start: number, now: number, segmenter: Intl.Segmenter,
): void {
    const text = node.data.slice(start)
    if (!text.trim() || activeCharacterList.length + text.length > MAX_ACTIVE_CHARACTER_COUNT) return
    const firstActiveIndex = activeCharacterList.length
    let nextBornAt = now
    for (let i = firstActiveIndex - 1; i >= 0; i--) {
        const previous = activeCharacterList[i]
        if (previous?.stream !== stream) continue
        nextBornAt = Math.max(now, previous.born + SPACING_MS)
        break
    }
    for (const {index, segment} of segmenter.segment(text)) {
        const offset = start + index
        activeCharacterList.push({stream, node, start: offset, end: offset + segment.length, born: nextBornAt, step: 0})
        nextBornAt += SPACING_MS
    }

    // 高速连续到达时只压缩还没开始的时间间隔，不推迟已经亮起来的字
    if (nextBornAt - SPACING_MS <= now + MAX_DELAY_MS) return
    const waitingCharacterList = activeCharacterList.filter(character => character.stream === stream && character.born > now)
    const interval = MAX_DELAY_MS / waitingCharacterList.length
    for (const [index, character] of waitingCharacterList.entries()) {
        character.born = Math.min(character.born, now + interval * (index + 1))
    }
}

// 普通分片相邻字符错开一档以上，密集输出时限制末字的起亮延迟
const SPACING_MS = 8
const MAX_DELAY_MS = 112
const MAX_ACTIVE_CHARACTER_COUNT = 512
