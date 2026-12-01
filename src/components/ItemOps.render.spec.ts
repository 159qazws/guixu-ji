// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import { useInventory } from '@/stores/inventory'
import { useAdventure } from '@/stores/adventure'
import ItemOps from './ItemOps.vue'

// 器铭只在「本世真问得东头土贡」时出现,落签仍只扣 1 颗天晶;
// 这里守入口条件、勾选/不勾选两条真实路径,以及落签后的展示。

function gear(): EquipmentInstance {
  return {
    uid: 'inscription-gear', templateId: 'weapon_t5', qualityRank: 5,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0
  }
}

function mountOps(it: EquipmentInstance, pinia: ReturnType<typeof freshStores>['pinia']) {
  return mount(ItemOps, { props: { item: it }, global: { plugins: [pinia] } })
}

describe('ItemOps 器铭', () => {
  it('未问得东头土贡:不出现器铭勾选', () => {
    const { pinia } = freshStores()
    const inv = useInventory()
    const it = gear()
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    const w = mountOps(it, pinia)
    expect(w.find('[data-sign-inscribe]').exists()).toBe(false)
  })

  it('已问得东头土贡:勾选落签后记器铭,仍只扣 1 颗天晶', async () => {
    const { pinia } = freshStores()
    const inv = useInventory()
    const adv = useAdventure()
    const it = gear()
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    adv.postTributes = { r_dongtou: HUNYUAN_CRYSTAL_ID }

    const w = mountOps(it, pinia)
    expect(w.find('[data-sign-inscribe]').exists()).toBe(true)
    await w.find('[data-sign-input]').setValue('归墟')
    await w.find('[data-sign-apply]').trigger('click')
    await nextTick()

    const signed = inv.items.find((x) => x.uid === it.uid)!
    expect(signed.sign).toEqual({
      text: '归墟',
      level: 1,
      inscription: { regionId: 'r_dongtou', materialId: HUNYUAN_CRYSTAL_ID }
    })
    expect(inv.materialCount(HUNYUAN_CRYSTAL_ID)).toBe(0)

    await w.setProps({ item: signed })
    const line = w.find('[data-sign-inscription]')
    expect(line.exists()).toBe(true)
    expect(line.text()).toContain('器铭 · 曾受东头土贡之晶')
    expect(line.attributes('data-sign-inscription-region')).toBe('r_dongtou')
  })

  it('取消勾选:只落签名,不记器铭', async () => {
    const { pinia } = freshStores()
    const inv = useInventory()
    const adv = useAdventure()
    const it = gear()
    inv.acquire(it)
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    adv.postTributes = { r_dongtou: HUNYUAN_CRYSTAL_ID }

    const w = mountOps(it, pinia)
    await w.find('[data-sign-inscribe]').setValue(false)
    await w.find('[data-sign-input]').setValue('只刻名')
    await w.find('[data-sign-apply]').trigger('click')
    await nextTick()

    const signed = inv.items.find((x) => x.uid === it.uid)!
    expect(signed.sign).toEqual({ text: '只刻名', level: 1 })
    expect(w.find('[data-sign-inscription]').exists()).toBe(false)
  })
})
