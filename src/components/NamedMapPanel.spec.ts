// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import NamedMapPanel from './NamedMapPanel.vue'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn } from '@/utils/gnum'
import { NAMED_MAPS, namedExploreRegionId } from '@/data/namedMaps'
import { chapterRegions } from '@/core/mainline'

// 面板级:证明「六张名场都露出」「门槛判词真的显示」「游历后地狱层才出现」——
// 只靠 core 单测,界面接错按钮也测不出来。

function boot(clearedChapters: number[] = []) {
  const { pinia } = freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = 12
  useResources().spiritStone = gn(1e9)
  const adv = useAdventure()
  adv.cleared = clearedChapters.flatMap((ch) => chapterRegions(ch).map((r) => r.id))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'adventure-grid', component: { template: '<div />' } },
      { path: '/main', name: 'adventure', component: { template: '<div />' } }
    ]
  })
  return { pinia, router }
}

describe('NamedMapPanel 渲染', () => {
  it('六处名场全列出;未通关的章节置灰并写明门槛', () => {
    const { pinia, router } = boot()
    const w = mount(NamedMapPanel, { global: { plugins: [pinia, router] } })
    expect(w.findAll('[data-named-map]')).toHaveLength(NAMED_MAPS.length)
    expect(w.text()).toContain('第 1 章')
    const first = w.find(`[data-named-map="${NAMED_MAPS[0].id}"]`)
    expect(first.text()).toContain('需先走完第 1 章')
    expect(first.find('button').attributes('disabled')).toBeDefined()
  })

  it('通关第一章后:游历按钮可用;游历后该卡地狱层才出现', async () => {
    const { pinia, router } = boot([1])
    const w = mount(NamedMapPanel, { global: { plugins: [pinia, router] } })
    await nextTick()

    const first = w.find(`[data-named-map="${NAMED_MAPS[0].id}"]`)
    const visitBtn = first.findAll('button').find((b) => b.text() === '游历')!
    expect(visitBtn.attributes('disabled')).toBeUndefined()

    await visitBtn.trigger('click')
    await nextTick()

    expect(first.attributes('data-named-visited')).toBe('1')
    // 游历后该地显出三重地狱;二重、三重置灰并写明要先破上一重
    expect(first.findAll('[data-named-hell]')).toHaveLength(3)
    expect(first.text()).toContain('地狱一重')
    expect(first.text()).toContain('地狱三重')
    expect(first.text()).toContain('先破地狱一重')
    expect(first.find('[data-named-hell="1"]').attributes('disabled')).toBeDefined()
    expect(first.find('[data-named-hell="2"]').attributes('disabled')).toBeDefined()
  })

  it('游历后出现探索入口;点击开图后按钮变「继续探索」', async () => {
    const { pinia, router } = boot([1])
    const w = mount(NamedMapPanel, { global: { plugins: [pinia, router] } })
    await nextTick()

    const first = w.find(`[data-named-map="${NAMED_MAPS[0].id}"]`)
    const visitBtn = first.findAll('button').find((b) => b.text() === '游历')!
    await visitBtn.trigger('click')
    await nextTick()

    const exploreBtn = first.find('[data-named-explore]')
    expect(exploreBtn.exists()).toBe(true)
    expect(exploreBtn.text()).toBe('探索')
    expect(first.text()).toContain(NAMED_MAPS[0].explore.terrain)

    await exploreBtn.trigger('click')
    await nextTick()
    expect(useAdventure().grid!.regionId).toBe(namedExploreRegionId(NAMED_MAPS[0].id))
    expect(first.find('[data-named-explore]').text()).toBe('继续探索')
  })

  it('破一重后:二重按钮点亮,进度按重记录', async () => {
    const { pinia, router } = boot([1])
    const w = mount(NamedMapPanel, { global: { plugins: [pinia, router] } })
    await nextTick()

    const first = w.find(`[data-named-map="${NAMED_MAPS[0].id}"]`)
    const visitBtn = first.findAll('button').find((b) => b.text() === '游历')!
    await visitBtn.trigger('click')
    await nextTick()

    await first.find('[data-named-hell="0"]').trigger('click')
    await nextTick()

    expect(first.find('[data-named-hell="0"]').attributes('data-named-hell-cleared')).toBe('1')
    expect(first.find('[data-named-hell="1"]').attributes('disabled')).toBeUndefined()
    expect(first.text()).toContain('地狱 1/3 重已破')
  })
})
