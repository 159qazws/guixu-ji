// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import InventoryView from './InventoryView.vue'
import { freshStores } from '@/utils/test-setup'
import { useInventory } from '@/stores/inventory'

async function mountView() {
  const { pinia } = freshStores()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  return mount(InventoryView, { global: { plugins: [pinia, router] } })
}

function gear(uid: string) {
  return {
    uid, templateId: 'weapon_t5', qualityRank: 5,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0
  }
}

describe('InventoryView 器铭角标', () => {
  it('已记器铭:行囊器格出现「铭」角标', async () => {
    const w = await mountView()
    useInventory().acquire({
      ...gear('inscribed-gear'),
      sign: {
        text: '归墟', level: 1,
        inscription: { regionId: 'r_dongtou', materialId: 'm_hunyuan_crystal' }
      }
    })
    await w.vm.$nextTick()

    const mark = w.find('[data-item-inscription-mark="1"]')
    expect(mark.exists()).toBe(true)
    expect(mark.text()).toBe('铭')
  })

  it('未记器铭:不出现角标,也不占位', async () => {
    const w = await mountView()
    useInventory().acquire({
      ...gear('plain-gear'),
      sign: { text: '只刻名', level: 1 }
    })
    await w.vm.$nextTick()

    expect(w.find('[data-item-inscription-mark="1"]').exists()).toBe(false)
  })
})
