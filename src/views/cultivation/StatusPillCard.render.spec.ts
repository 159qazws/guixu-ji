// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { freshStores } from '@/utils/test-setup'
import { useCultivation } from '@/stores/cultivation'
import StatusPillCard from './StatusPillCard.vue'

/**
 * 状态卡「减益可见」的渲染级守卫。
 *
 * 数据层早已写好伤势减益(buffs 表的 mods),败退说明也逐项报了(code/defeatPenalty);
 * 但玩家要回头查「我现在还扛着什么」,只有这张卡 —— 若卡上只印名字与余时,
 * 读代码看不出缺口,玩家却两眼一抹黑。这里盯三件事:
 *   ① 每个状态都带效果行(不是只有名字与倒计时);
 *   ② 重伤写成「攻击加成 −12%」,数值跟数据一致;
 *   ③ 增益也写清(顿悟 → 修行速度 +50%),不只负面才露。
 */

function mountCard(buffIds: string[]) {
  const { pinia } = freshStores()
  const cult = useCultivation()
  for (const id of buffIds) cult.addBuff(id)
  return mount(StatusPillCard, { global: { plugins: [pinia] } })
}

describe('StatusPillCard:状态效果可见', () => {
  it('重伤写明伤口在哪(与数据同源)', () => {
    const w = mountCard(['wound_heavy'])
    const row = w.find('[data-buff="wound_heavy"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('重伤')
    const effect = w.find('[data-buff-effect="wound_heavy"]')
    expect(effect.exists()).toBe(true)
    expect(effect.text()).toContain('攻击加成')
    expect(effect.text()).toContain('−12%')
  })

  it('增益也写清加成,不只负面才有说明', () => {
    const w = mountCard(['insight'])
    const effect = w.find('[data-buff-effect="insight"]')
    expect(effect.exists()).toBe(true)
    expect(effect.text()).toContain('修行速度')
    expect(effect.text()).toContain('+50%')
  })

  it('无状态时给空态而不是一段空白', () => {
    const w = mountCard([])
    expect(w.findAll('[data-buff]')).toHaveLength(0)
    expect(w.text()).toContain('暂无状态加身')
  })
})
