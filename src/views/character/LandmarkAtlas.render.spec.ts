// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import LandmarkAtlas from './LandmarkAtlas.vue'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { MAINLINE_REGIONS } from '@/data/regions'

/**
 * 地脉全录纪念卷的渲染守卫:
 *  · 21 处地域、21 位守人、42 味土贡、126 条题记必须真的同屏;
 *  · 只读,不往 adventure 里多写一份“已读卷”;
 *  · 收卷只 emit close,不自己改父组件状态。
 */
async function mountAtlas() {
  const { pinia } = freshStores()
  const adv = useAdventure()
  adv.cleared.push(...MAINLINE_REGIONS.map((r) => r.id))
  const before = JSON.stringify(adv.$state)
  const w = mount(LandmarkAtlas, { global: { plugins: [pinia] } })
  return { w, adv, before }
}

describe('LandmarkAtlas 地脉全录纪念卷', () => {
  it('21 处、21 位守人、42 味土贡、126 条题记全部同屏', async () => {
    const { w } = await mountAtlas()
    expect(w.findAll('[data-landmark-atlas-region]').length).toBe(21)
    expect(w.findAll('[data-landmark-atlas-keeper]').length).toBe(21)
    expect(w.findAll('[data-landmark-atlas-tribute]').length).toBe(42)
    expect(w.findAll('[data-landmark-atlas-line]').length).toBe(126)
    const stats = w.find('[data-landmark-atlas-stats]').text()
    expect(stats).toContain('21')
    expect(stats).toContain('42')
    expect(stats).toContain('126')
  })

  it('每处地名、守人与两味土贡能对得上', async () => {
    const { w } = await mountAtlas()
    const qingyun = w.find('[data-landmark-atlas-region="r_qingyun"]')
    expect(qingyun.text()).toContain('苍梧林海')
    expect(qingyun.find('[data-landmark-atlas-keeper="r_qingyun"]').text()).toContain('陆青梧')
    expect(qingyun.find('[data-landmark-atlas-keeper="r_qingyun"]').text()).toContain('守雾人')
    expect(qingyun.findAll('[data-landmark-atlas-tribute]').length).toBe(2)
    expect(qingyun.text()).toContain('妖兽皮')
    expect(qingyun.findAll('[data-landmark-atlas-line]').length).toBe(6)
  })

  it('只读:打开纪念卷不新增存档字段', async () => {
    const { w, adv, before } = await mountAtlas()
    expect(adv.cleared.length).toBe(21)
    expect(JSON.stringify(adv.$state)).toBe(before)
    expect(w.find('[data-landmark-atlas]').exists()).toBe(true)
  })

  it('收卷只 emit close,不动父组件状态', async () => {
    const { w } = await mountAtlas()
    await w.find('[data-landmark-atlas-close]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
    expect(w.find('[data-landmark-atlas]').exists()).toBe(true)
  })
})
