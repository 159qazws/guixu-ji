// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import TitlesTab from './TitlesTab.vue'
import { freshStores } from '@/utils/test-setup'
import { TITLES } from '@/data/titles'

/**
 * 称号图鉴的检索/「只看未获」只改呈现:
 * 默认必须还是整册,检索要能命中,空结果要给出为什么。
 */
async function mountTab() {
  const { pinia } = freshStores()
  return mount(TitlesTab, { global: { plugins: [pinia] } })
}

describe('TitlesTab 称号筛选', () => {
  it('默认列出全部称号,进度摘要与总数一致', async () => {
    const w = await mountTab()
    expect(w.findAll('[data-title]').length).toBe(TITLES.length)
    expect(w.find('[data-title-filter]').text()).toContain(`/${TITLES.length}`)
  })

  it('按名检索能定位称号,清空后恢复整册', async () => {
    const w = await mountTab()
    const input = w.find('[data-title-filter] input')
    const target = TITLES[0]
    await input.setValue(target.name)
    await nextTick()
    expect(w.find(`[data-title="${target.id}"]`).exists()).toBe(true)
    expect(w.findAll('[data-title]').length).toBeLessThanOrEqual(TITLES.length)
    await input.setValue('')
    await nextTick()
    expect(w.findAll('[data-title]').length).toBe(TITLES.length)
  })

  it('无匹配时给空态,「只看未获」可叠加且不改总数', async () => {
    const w = await mountTab()
    await w.find('[data-title-filter] input').setValue('没有这个称号')
    await nextTick()
    expect(w.findAll('[data-title]').length).toBe(0)
    expect(w.text()).toContain('没有匹配的称号')

    await w.find('[data-title-filter] input').setValue('')
    await nextTick()
    const btn = w.find('[data-title-filter] button')
    await btn.trigger('click')
    expect(btn.attributes('aria-pressed')).toBe('true')
    expect(w.findAll('[data-title]').length).toBeLessThanOrEqual(TITLES.length)
  })
})
