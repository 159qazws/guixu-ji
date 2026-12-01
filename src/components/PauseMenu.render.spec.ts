// @vitest-environment happy-dom
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PauseMenu from './PauseMenu.vue'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from '@/stores/settings'

/**
 * 暂停菜单的**渲染级**测试(node 环境换成 happy-dom,逐文件声明,不影响其余用例)。
 *
 * 前面那份 pauseMenuWiring.spec 钉的是「源码里有没有接上」;这里钉的是
 * 「挂上去之后真的能点、焦点真的会动」—— 两类断言互补:源码守卫防重构丢接线,
 * 渲染测试防接线对了但行为不对(比如 @click.self 写成 @click、焦点没还回去)。
 */

function mountMenu(open: boolean) {
  const { pinia } = freshStores()
  const wrapper = mount(PauseMenu, { props: { open }, global: { plugins: [pinia] } })
  return { wrapper, pinia }
}

const card = () => document.body.querySelector<HTMLElement>('.pause-card')
const veil = () => document.body.querySelector<HTMLElement>('.pause-veil')
const buttons = () => [...(card()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]

beforeEach(() => { document.body.innerHTML = '' })
afterEach(() => { document.body.innerHTML = '' })

describe('暂停菜单渲染', () => {
  it('关闭时不渲染任何东西(不占层、不吃点击)', () => {
    mountMenu(false)
    expect(veil()).toBeNull()
    expect(document.body.textContent?.trim()).toBe('')
  })

  it('打开后渲染模态对话,aria 三件套齐全', async () => {
    mountMenu(true)
    await nextTick()
    const el = card()
    expect(el).not.toBeNull()
    expect(el!.getAttribute('role')).toBe('dialog')
    expect(el!.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(el!.getAttribute('aria-labelledby')!)?.textContent).toContain('暂且歇手')
    expect(document.getElementById(el!.getAttribute('aria-describedby')!)).not.toBeNull()
  })

  it('四颗按钮都在,文案与用途一一对上', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    const texts = buttons().map((b) => b.textContent?.trim())
    expect(texts).toEqual(['继续修行', '图例与说明', '设置', '回主界面'])
    // 「继续修行」是主按钮(视觉上要有区分),不能和其余同款
    expect(buttons()[0].className).toContain('pause-btn-primary')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('点「继续修行」发出 close', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    buttons()[0].click()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('三处去向各自发出对应事件,不会互相串', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    buttons()[1].click()
    buttons()[2].click()
    buttons()[3].click()
    expect(wrapper.emitted('guide')).toHaveLength(1)
    expect(wrapper.emitted('settings')).toHaveLength(1)
    expect(wrapper.emitted('home')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('点遮罩空白处收起;点卡片本体不收(click.self 没写成 click)', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    card()!.click()
    expect(wrapper.emitted('close')).toBeUndefined()
    veil()!.click()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('Esc 收起菜单', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('别键不误伤(方向键/回车都不会关)', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(wrapper.emitted('close')).toBeUndefined()
  })
})

describe('暂停菜单焦点', () => {
  it('打开时焦点落在「继续修行」', async () => {
    mountMenu(true)
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(buttons()[0])
  })

  it('关闭后焦点还回打开前的元素', async () => {
    const trigger = document.createElement('button')
    trigger.textContent = '顶栏暂停'
    document.body.appendChild(trigger)
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    const { wrapper } = mountMenu(false)
    await wrapper.setProps({ open: true })
    await nextTick(); await nextTick()
    expect(document.activeElement).toBe(buttons()[0])

    await wrapper.setProps({ open: false })
    await nextTick()
    expect(document.activeElement).toBe(trigger)
  })

  it('Tab 在末颗上回到首颗(焦点圈在菜单内)', async () => {
    mountMenu(true)
    await nextTick(); await nextTick()
    const list = buttons()
    list[list.length - 1].focus()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(document.activeElement).toBe(list[0])
  })

  it('Shift+Tab 在首颗上回到末颗', async () => {
    mountMenu(true)
    await nextTick(); await nextTick()
    const list = buttons()
    list[0].focus()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(document.activeElement).toBe(list[list.length - 1])
  })

  it('关闭后 Esc 监听被摘掉(不再吞按键)', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    await wrapper.setProps({ open: false })
    await nextTick()
    const before = wrapper.emitted('close')?.length ?? 0
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')?.length ?? 0).toBe(before)
  })
})

describe('暂停菜单降级', () => {
  it('游戏内「减动效」开着时,遮罩挂上 fx-reduced 类', async () => {
    const { pinia } = freshStores()
    const settings = useSettings()
    settings.reduceFx = true
    const wrapper = mount(PauseMenu, { props: { open: true }, global: { plugins: [pinia] } })
    await nextTick()
    expect(veil()!.className).toContain('fx-reduced')
    // 关掉开关后重开即回正常态(同一实例上响应式生效)
    settings.reduceFx = false
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await nextTick()
    expect(veil()!.className).not.toContain('fx-reduced')
  })

  it('真实挂到 body 上(不受页内祖先的层叠上下文与 overflow 限制)', async () => {
    const { wrapper } = mountMenu(true)
    await nextTick()
    // 在 body 里,但不在组件自己的根节点内 —— 即 Teleport 真的生效了
    expect(document.body.contains(veil()!)).toBe(true)
    expect(wrapper.element.contains(veil()!)).toBe(false)
  })
})
