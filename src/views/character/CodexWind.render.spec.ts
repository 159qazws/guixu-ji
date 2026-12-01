// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import CodexTab from './CodexTab.vue'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'

/**
 * 风物志的渲染守卫:
 *   · 42 条全在页上,不会出现“数据有、界面只画一部分”;
 *   · 通关苍梧林海后只揭开它的两条,盘蛇古径仍是「未记」;
 *   · 未揭开时只给地名与解锁条件,不把标题/正文提前漏出来。
 */

async function mountWind(cleared: string[]) {
  const { pinia } = freshStores()
  useAdventure().cleared = cleared
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
  const windTab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('风物'))
  expect(windTab, '图鉴里找不到「风物」页签').toBeTruthy()
  await windTab!.trigger('click')
  await nextTick()
  return w
}

describe('CodexTab 风物志渲染', () => {
  it('42 条全部渲染,且页签带进度', async () => {
    const w = await mountWind(['r_qingyun'])
    expect(w.findAll('[data-wind-lore]').length).toBe(42)
    expect(w.find('button.hub-tab[aria-current="true"]').text()).toContain('风物 2/42')
  })

  it('通关苍梧林海只揭开两条,盘蛇古径仍锁着', async () => {
    const w = await mountWind(['r_qingyun'])
    const qingyun = w.find('[data-wind-lore="wl_qingyun_1"]')
    expect(qingyun.text()).toContain('雾松')
    expect(qingyun.text()).toContain('苍梧林海')

    const locked = w.find('[data-wind-lore="wl_snakemount_1"]')
    expect(locked.text()).toContain('未记之风物')
    expect(locked.text()).toContain('通关「盘蛇古径」后')
    expect(locked.text()).not.toContain('听碑的蛇')
  })
})
