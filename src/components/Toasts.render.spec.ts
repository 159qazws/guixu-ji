// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Toasts from './Toasts.vue'
import { freshStores } from '@/utils/test-setup'
import { useUi } from '@/stores/ui'

/**
 * Toast 是「所有页面的反馈出口」:它错了,全站的点击都像没反应。
 * 渲染级测试盯四件事:出没出、颜色对不对、点了会不会散、上限会不会堆爆。
 */

function mountToasts() {
  const { pinia } = freshStores()
  const wrapper = mount(Toasts, { global: { plugins: [pinia] } })
  return { wrapper, ui: useUi() }
}

type ToastWrapper = ReturnType<typeof mountToasts>['wrapper']

/** 只取「可点的条子」:过渡组件的桩会带自己的壳,按业务类名取更稳 */
const rows = (w: ToastWrapper) =>
  w.findAll('.pointer-events-auto.cursor-pointer').map((n) => n.element as HTMLElement)

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('Toast 渲染', () => {
  it('初始无内容时不渲染任何条子', () => {
    const { wrapper } = mountToasts()
    expect(rows(wrapper)).toHaveLength(0)
  })

  it('推一条即出现,文案原样显示', async () => {
    const { wrapper, ui } = mountToasts()
    ui.toast('灵石不足', 'bad')
    await nextTick()
    expect(rows(wrapper)).toHaveLength(1)
    expect(rows(wrapper)[0].textContent?.trim()).toBe('灵石不足')
  })

  it('三种语气各挂各的记号,不会串色', async () => {
    const { wrapper, ui } = mountToasts()
    ui.toast('寻常', 'info')
    ui.toast('得了', 'good')
    ui.toast('坏了', 'bad')
    await nextTick()
    const tones = rows(wrapper).map((r) => r.dataset.tone)
    expect(tones).toEqual(['info', 'good', 'bad'])
    // 三种语气互斥:每条只带自己的 data-tone,不叠别人的语义
    expect(tones.filter((t) => t === 'good')).toHaveLength(1)
    expect(tones.filter((t) => t === 'bad')).toHaveLength(1)
  })

  it('点一下即散,并且只散这一条', async () => {
    const { wrapper, ui } = mountToasts()
    ui.toast('一', 'info')
    ui.toast('二', 'good')
    await nextTick()
    expect(rows(wrapper)).toHaveLength(2)
    rows(wrapper)[0].click()
    await nextTick()
    expect(rows(wrapper)).toHaveLength(1)
    expect(rows(wrapper)[0].textContent?.trim()).toBe('二')
  })

  it('超过上限只留最近 4 条(不会堆满屏)', async () => {
    const { wrapper, ui } = mountToasts()
    for (let i = 1; i <= 7; i++) ui.toast(`第${i}条`, 'info')
    await nextTick()
    const texts = rows(wrapper).map((r) => r.textContent?.trim())
    expect(texts).toHaveLength(4)
    expect(texts).toEqual(['第4条', '第5条', '第6条', '第7条'])
  })

  it('到时自动散(4.2 秒),不用玩家点', async () => {
    const { wrapper, ui } = mountToasts()
    ui.toast('会自己走', 'info')
    await nextTick()
    expect(rows(wrapper)).toHaveLength(1)
    vi.advanceTimersByTime(4300)
    await nextTick()
    expect(rows(wrapper)).toHaveLength(0)
  })
})
