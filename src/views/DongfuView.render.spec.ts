// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import DongfuView from './DongfuView.vue'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { useAdventure } from '@/stores/adventure'
import { profileFromLegacy } from '@/core/linggenGen'

async function mountView() {
  const { pinia } = freshStores()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  return mount(DongfuView, { global: { plugins: [pinia, router] } })
}

async function openTab(w: ReturnType<typeof mount>, label: string) {
  const tab = w.findAll('button.hub-tab').find((b) => b.text().startsWith(label))
  expect(tab, `找不到「${label}」页签`).toBeTruthy()
  await tab!.trigger('click')
  await nextTick()
  return tab!
}

async function pickTribute(w: ReturnType<typeof mount>, kind: 'pill_tribute' | 'forge_tribute', id: string) {
  await w.find(`[data-pick="${kind}"]`).trigger('click')
  await nextTick()
  const option = w.findAll('[data-pick-option]').find((b) => b.attributes('data-pick-option') === id)
  expect(option, `选单里找不到土贡 ${id}`).toBeTruthy()
  await option!.trigger('click')
  await nextTick()
}

describe('DongfuView 土贡入炉入口', () => {
  it('炼器炉:选中炼器土贡后,同一炉从五矿降为四矿,锻造后扣矿与土贡各一次', async () => {
    const w = await mountView()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    inv.addMaterial('m_ore_iron', 4)
    inv.addMaterial('m_beast_hide', 1)

    await openTab(w, '炼器炉')
    const pick = w.find('[data-tribute-pick="forge"]')
    expect(pick.exists()).toBe(true)
    await pickTribute(w, 'forge_tribute', 'm_beast_hide')

    const btn = w.find('[data-forge-btn="m_ore_iron"]')
    expect(btn.attributes('data-forge-ore-need')).toBe('4')
    expect(w.find('[data-forge-tribute="1"]').text()).toContain('妖兽皮')
    await btn.trigger('click')
    await nextTick()

    expect(inv.materialCount('m_ore_iron')).toBe(0)
    expect(inv.materialCount('m_beast_hide')).toBe(0)
    expect(useAdventure().tributeUses.m_beast_hide).toBe(1)
    expect(inv.items.length).toBe(1)
  })

  it('炼丹炉:选中炼丹土贡后,丹方灵草数即时减一,并写明代料', async () => {
    const w = await mountView()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 4
    useDongfu().levels.alchemy = 4
    useInventory().addMaterial('m_herb_common', 1)

    await openTab(w, '炼丹炉')
    const pick = w.find('[data-tribute-pick="furnace"]')
    expect(pick.exists()).toBe(true)
    await pickTribute(w, 'pill_tribute', 'm_herb_common')

    expect(w.find('[data-tribute-active="pill"]').exists()).toBe(true)
    expect(w.find('[data-tribute-active="pill"]').text()).toContain('寻常灵草')
    expect(w.find('[data-block="recipe-detail"]').text()).toContain('代一株灵草')
  })

  it('没有可用土贡时给出空态说明,不显示选择器', async () => {
    const w = await mountView()
    await openTab(w, '炼器炉')
    expect(w.find('[data-tribute-pick="forge"]').exists()).toBe(false)
    expect(w.find('[data-block="forge"]').text()).toContain('尚无可用土贡')
  })

  it('模板注释不会被当作正文渲染到炉台下方', async () => {
    const w = await mountView()
    expect(w.text()).not.toContain('遮罩点击空白即收回')
    expect(w.text()).not.toContain('门槛不足的项显式标因')
  })
})
