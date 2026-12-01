import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// 「时间必须接响应式」守卫(源码级)。
//
// 这一组防的是同一类很容易复发的缺陷:computed 里直接写 Date.now()。
// computed 只认响应式依赖 —— 依赖里没有时间,它就永远返回第一次算出的值,
// 界面表现为「倒计时停在起算那一刻」。这类问题类型检查查不出、纯逻辑测试也查不出
// (函数本身每次调用结果都对),只有把纪律钉在源码上才不会回退。
const p = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

/** 取某个 computed 定义处的源码段(从 `const X = computed(` 到该段结束前的 600 字) */
function block(src: string, name: string): string {
  const at = src.indexOf(`const ${name} = computed(`)
  expect(at, `${name} 未找到`).toBeGreaterThan(-1)
  return src.slice(at, at + 600)
}

describe('时间类 computed 必须读共享时钟', () => {
  it('修炼页:参悟进度与剩余时长跟着 nowTick 走', () => {
    // 拆分后这两处 computed 搬进了 views/cultivation/StudyCard.vue ——
    // 外壳只负责摆放,时间纪律跟着「真正算它的那一处」走
    const src = p('../views/cultivation/StudyCard.vue')
    expect(src).toContain("import { useNowTick } from '@/composables/useNowTick'")
    expect(src).toContain('const nowTick = useNowTick()')
    expect(block(src, 'studyLeft')).toMatch(/nowTick\.value/)
    expect(block(src, 'studyRatio')).toMatch(/nowTick\.value/)
  })

  it('坊市算卦:卦力剩余时限跟着 nowTick 走', () => {
    const src = p('../components/MarketHexagramPanel.vue')
    expect(src).toContain('const nowTick = useNowTick()')
    expect(block(src, 'expireText')).toMatch(/nowTick\.value/)
  })

  it('世界记忆:抚存倒计时跟着 nowTick 走', () => {
    const src = p('../views/WorldMemoryView.vue')
    expect(src).toContain('const nowTick = useNowTick(30000)')
    expect(block(src, 'suppressedRows')).toMatch(/nowTick\.value/)
  })

  it('赛季任务:本周是否已领跟着 nowTick 走(跨周自动归位)', () => {
    const src = p('../components/SeasonTaskPanel.vue')
    expect(src).toContain('const nowTick = useNowTick(30000)')
    expect(block(src, 'weeklyChestClaimed')).toMatch(/nowTick\.value/)
  })
})
