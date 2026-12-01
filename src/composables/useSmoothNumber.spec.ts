import { describe, expect, it } from 'vitest'
import { ref, nextTick } from 'vue'
import { useSmoothNumber, useSmoothRatio } from './useSmoothNumber'

// 平滑层的三条纪律必须成立,否则「平滑」会变成「拖沓」或「假数据」:
//   ① 只平滑显示,不动真值;② 追上就停;③ 大跳不拖(瞬移)。

describe('数值平滑', () => {
  it('初始即等于真值(不出现从 0 滚上来的假象)', () => {
    const src = ref(123.4)
    const { shown } = useSmoothNumber(src)
    expect(shown.value).toBe(123.4)
  })

  it('小变化不被吞:目标值变化后会被追上(非浏览器环境直接吸附)', async () => {
    const src = ref(100)
    const { shown, changed } = useSmoothNumber(src, { snapBelow: 0.01 })
    src.value = 100.5
    await nextTick()
    expect(changed.value).toBe(true) // 变化被标记(用于闪光)
    // rAF 降级为同步执行 → 立即吸附
    expect(shown.value).toBeCloseTo(100.5, 3)
  })

  it('大跳瞬移:超过 jumpAbove 直接到目标,不慢慢滚', () => {
    const src = ref(0)
    const { shown } = useSmoothNumber(src, { jumpAbove: 1000 })
    src.value = 1e9 // 模拟离线归来一次涨很多
    expect(shown.value).toBe(1e9)
  })

  it('比例平滑:jumpAbove 为 0.5,跨半程的变化瞬移', () => {
    const src = ref(0.2)
    const { shown } = useSmoothRatio(src)
    src.value = 0.9
    expect(shown.value).toBe(0.9)
  })

  it('不动真值:平滑只读源,源本身不被改写', () => {
    const src = ref(50)
    useSmoothNumber(src)
    src.value = 60
    expect(src.value).toBe(60)
  })
})
