// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import StudyCard from './StudyCard.vue'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'

function mountStudying() {
  const { pinia } = freshStores()
  const cult = useCultivation()
  cult.learn('gf_duanchao')
  cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: Date.now(), needSec: 600, cost: 5, toLevel: 2 })
  return mount(StudyCard, { global: { plugins: [pinia] } })
}

/** 抄经卡:土贡代纸入口只在有对应阶土贡时出现,点选即代,不改残页。 */
describe('StudyCard 土贡代纸', () => {
  beforeEach(() => freshStores())

  it('没有抄经土贡时不显示代纸入口,也不使用原生 select', () => {
    const w = mountStudying()
    expect(w.find('[data-tribute-paper-open="1"]').exists()).toBe(false)
    expect(w.find('select').exists()).toBe(false)
  })

  it('有对应阶土贡时出现入口,点开底部选单并完成代纸', async () => {
    const w = mountStudying()
    const inv = useInventory()
    const res = useResources()
    const adv = useAdventure()
    inv.addMaterial('m_page_old', 1)
    res.addPage(1, 2)
    await nextTick()

    const open = w.find('[data-tribute-paper-rank="1"]')
    expect(open.exists()).toBe(true)
    expect(open.text()).toContain('土贡代纸 · 1 味')
    await open.trigger('click')
    await nextTick()

    const sheet = w.find('[data-tribute-paper-sheet="1"]')
    expect(sheet.exists()).toBe(true)
    expect(sheet.text()).toContain('以土贡代纸 · 残页')
    expect(sheet.text()).toContain('抵 30 息')
    expect(sheet.find('[data-tribute-paper-option="1"]').exists()).toBe(true)
    expect(w.find('select').exists()).toBe(false)

    const startedBefore = useCultivation().studying!.startedAt
    await sheet.find('[data-tribute-paper-option="1"]').trigger('click')
    await nextTick()
    expect(inv.materialCount('m_page_old')).toBe(0)
    expect(adv.tributeUses.m_page_old).toBe(1)
    expect(res.pageOf(1)).toBe(2)
    expect(useCultivation().studying!.startedAt).toBeLessThan(startedBefore)
    expect(w.find('[data-tribute-paper-sheet="1"]').exists()).toBe(false)
  })

  it('土贡用尽后入口消失,残页按钮仍可照常使用', async () => {
    const w = mountStudying()
    const inv = useInventory()
    const adv = useAdventure()
    inv.addMaterial('m_page_old', 1)
    adv.tributeUses = { m_page_old: 3 }
    await nextTick()
    expect(w.find('[data-tribute-paper-rank="1"]').exists()).toBe(false)
    expect(w.find('[data-block="study"]').exists()).toBe(true)
  })
})
