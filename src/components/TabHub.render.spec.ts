// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, markRaw, nextTick, defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import TabHub from './TabHub.vue'
import type { HubTab } from './tabHub'
import { freshStores } from '@/utils/test-setup'

/**
 * TabHub 是全站二级页签的唯一实现(主页、洞府、行囊、伙伴等十余处都用它)。
 * 它错了不是一处页面坏,而是「点页签没反应」遍布全站 —— 值得一组渲染级测试。
 */

function makeRouter() {
  const Blank = defineComponent({ render: () => h('div', { class: 'blank-page' }) })
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', name: 'root', component: Blank }]
  })
}

async function mountHub(
  tabs: HubTab[],
  opts: { initial?: string; sync?: boolean; active?: string; extra?: Record<string, string>; attach?: boolean } = {}
) {
  const { pinia } = freshStores()
  const router = makeRouter()
  const query = { ...(opts.extra ?? {}), ...(opts.active ? { tab: opts.active } : {}) }
  await router.push({ path: '/', query })
  await router.isReady()
  const wrapper = mount(TabHub, {
    props: { tabs, initial: opts.initial, sync: opts.sync },
    global: { plugins: [pinia, router] },
    ...(opts.attach ? { attachTo: document.body } : {})
  })
  return { wrapper, router }
}

const TABS: HubTab[] = [
  { key: 'a', label: '甲' },
  { key: 'b', label: '乙' },
  { key: 'c', label: '丙', dot: true }
]

const tabButtons = (w: ReturnType<typeof mount>) => w.findAll('[role="tab"]')

describe('TabHub 渲染', () => {
  it('语义上是 tablist,每颗都是 tab,文案按序', async () => {
    const { wrapper } = await mountHub(TABS)
    expect(wrapper.find('[role="tablist"]').exists()).toBe(true)
    expect(tabButtons(wrapper).map((b) => b.text())).toEqual(['甲', '乙', '丙'])
  })

  it('默认选中第一颗,只有它带 aria-current=true', async () => {
    const { wrapper } = await mountHub(TABS)
    const b = tabButtons(wrapper)
    // aria-current 的「非当前」合法值就是 'false',这里要的是「只有一颗 true」
    expect(b.map((x) => x.attributes('aria-current'))).toEqual(['true', 'false', 'false'])
  })

  it('带 dot 的页签才挂红点(其余没有)', async () => {
    const { wrapper } = await mountHub(TABS)
    const b = tabButtons(wrapper)
    expect(b[0].find('.ink-dot').exists()).toBe(false)
    expect(b[1].find('.ink-dot').exists()).toBe(false)
    expect(b[2].find('.ink-dot').exists()).toBe(true)
  })

  it('initial 指定初始页签;给了非法 key 时回落到第一颗', async () => {
    const a = await mountHub(TABS, { initial: 'b' })
    expect(tabButtons(a.wrapper)[1].attributes('aria-current')).toBe('true')
    const b = await mountHub(TABS, { initial: '不存在' })
    expect(tabButtons(b.wrapper)[0].attributes('aria-current')).toBe('true')
  })

  it('点击切换:aria-current 跟着走,同一时刻只有一颗被选中', async () => {
    const { wrapper } = await mountHub(TABS)
    await tabButtons(wrapper)[1].trigger('click')
    await nextTick()
    expect(tabButtons(wrapper).map((x) => x.attributes('aria-current'))).toEqual(['false', 'true', 'false'])
  })

  it('插槽模式:切页签时插槽拿到新 active(承载页据此换内容)', async () => {
    const { pinia } = freshStores()
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const wrapper = mount(TabHub, {
      props: { tabs: TABS },
      slots: { default: (p: { active: string }) => h('span', { class: 'probe' }, p.active) },
      global: { plugins: [pinia, router] }
    })
    expect(wrapper.find('.probe').text()).toBe('a')
    await tabButtons(wrapper)[2].trigger('click')
    expect(wrapper.find('.probe').text()).toBe('c')
  })

  it('组件模式:挂在页签上的组件随切换重建(不会复用旧实例)', async () => {
    const { pinia } = freshStores()
    const router = makeRouter()
    await router.push('/')
    await router.isReady()
    const A = markRaw(defineComponent({ render: () => h('div', { class: 'page-a' }, 'A') }))
    const B = markRaw(defineComponent({ render: () => h('div', { class: 'page-b' }, 'B') }))
    const tabs: HubTab[] = [
      { key: 'a', label: '甲', comp: A },
      { key: 'b', label: '乙', comp: B }
    ]
    const wrapper = mount(TabHub, { props: { tabs }, global: { plugins: [pinia, router] } })
    expect(wrapper.find('.page-a').exists()).toBe(true)
    expect(wrapper.find('.page-b').exists()).toBe(false)
    await tabButtons(wrapper)[1].trigger('click')
    expect(wrapper.find('.page-a').exists()).toBe(false)
    expect(wrapper.find('.page-b').exists()).toBe(true)
  })

  it('sync 模式:从 ?tab= 取初值,切换后回写 query(其余参数保留)', async () => {
    const { wrapper, router } = await mountHub(TABS, { sync: true, active: 'b', extra: { keep: '1' } })
    expect(tabButtons(wrapper)[1].attributes('aria-current')).toBe('true')
    await tabButtons(wrapper)[2].trigger('click')
    // router.replace 是异步导航,等它落地再读 query
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ tab: 'c', keep: '1' })
  })

  it('sync 模式下 query 变成非法值时回到第一颗(不留在空白页)', async () => {
    const { wrapper, router } = await mountHub(TABS, { sync: true })
    await router.replace({ query: { tab: '乱码' } })
    await nextTick()
    expect(tabButtons(wrapper)[0].attributes('aria-current')).toBe('true')
  })
})

/**
 * 页签键盘:只收在页签栏内部(←/→ 循环、Home/End 首尾),焦点跟到新页签。
 *
 * 不做全局字母键 —— 免得和输入框、弹窗、战斗操作抢键。
 */
describe('TabHub 页签键盘', () => {
  it('←/→ 循环换页,Home/End 跳到首尾', async () => {
    const { wrapper } = await mountHub(TABS)
    const current = () => tabButtons(wrapper).map((x) => x.attributes('aria-current'))

    await tabButtons(wrapper)[0].trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(current()).toEqual(['false', 'true', 'false'])

    await tabButtons(wrapper)[1].trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(current()).toEqual(['false', 'false', 'true'])

    // 尾 → 首
    await tabButtons(wrapper)[2].trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(current()).toEqual(['true', 'false', 'false'])

    // 首 → 尾
    await tabButtons(wrapper)[0].trigger('keydown', { key: 'ArrowLeft' })
    await nextTick()
    expect(current()).toEqual(['false', 'false', 'true'])

    await tabButtons(wrapper)[2].trigger('keydown', { key: 'Home' })
    await nextTick()
    expect(current()).toEqual(['true', 'false', 'false'])

    await tabButtons(wrapper)[0].trigger('keydown', { key: 'End' })
    await nextTick()
    expect(current()).toEqual(['false', 'false', 'true'])
  })

  it('切换后焦点跟到新页签,键盘用户不必再 Tab 一轮', async () => {
    const { wrapper } = await mountHub(TABS, { attach: true })
    try {
      await tabButtons(wrapper)[0].trigger('keydown', { key: 'ArrowRight' })
      await nextTick()
      expect(document.activeElement).toBe(tabButtons(wrapper)[1].element)
    } finally {
      wrapper.unmount()
    }
  })
})

/**
 * 换页动效(2026-11-05)。
 *
 * 动画本身在 style.css 里(hubSwapIn),这里守的是「接线」:
 * 类挂得上、播完自己摘、连点不会把两段位移叠在一起。
 */
describe('TabHub 换页动效', () => {
  afterEach(() => { vi.useRealTimers() })

  it('换页时给内容区挂 hub-swap,播完自行摘掉', async () => {
    const { wrapper } = await mountHub(TABS)
    expect(wrapper.classes()).not.toContain('hub-swap')
    vi.useFakeTimers()
    await tabButtons(wrapper)[1].trigger('click')
    await nextTick()
    expect(wrapper.classes()).toContain('hub-swap')
    // 340ms 本体 + 60ms 逐子元素延迟,占位 420ms;多等一点确保计时器已经落地
    vi.advanceTimersByTime(500)
    await nextTick()
    expect(wrapper.classes()).not.toContain('hub-swap')
  })

  it('冷却内连点:第二次不重播,也不把收尾时间往后拖', async () => {
    const { wrapper } = await mountHub(TABS)
    vi.useFakeTimers()
    await tabButtons(wrapper)[1].trigger('click')
    await nextTick()
    expect(wrapper.classes()).toContain('hub-swap')

    // 距离上次换页不足 120ms 冷却 → 治理器拒绝第二次
    vi.advanceTimersByTime(80)
    await tabButtons(wrapper)[2].trigger('click')
    await nextTick()
    expect(wrapper.classes()).toContain('hub-swap')

    // 若第二次重置了计时器,此刻(累计 480ms)应当还挂着;实际 420ms 就该收尾
    vi.advanceTimersByTime(400)
    await nextTick()
    expect(wrapper.classes()).not.toContain('hub-swap')
  })
})
