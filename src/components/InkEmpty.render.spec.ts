// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import InkEmpty from './InkEmpty.vue'

/**
 * 空态是全站约 15 处「这一屏没东西」的兜底画面。它本身极简,
 * 但有两件事错了会成批出问题:装饰图被读屏念出来、说明文字没渲染。
 */
describe('空态渲染', () => {
  it('只传文字:说明渲染出来,插槽为空', () => {
    const w = mount(InkEmpty, { props: { text: '尚无可观之物' } })
    expect(w.text()).toContain('尚无可观之物')
    expect(w.find('svg').exists()).toBe(true)
  })

  it('装饰图对读屏隐藏(纯装饰不该占用朗读)', () => {
    const w = mount(InkEmpty, { props: { text: 'x' } })
    expect(w.find('svg').attributes('aria-hidden')).toBe('true')
  })

  it('不传文字时不出空段落,只留图形(可用插槽自填)', () => {
    const w = mount(InkEmpty)
    expect(w.find('p').exists()).toBe(false)
    expect(w.find('svg').exists()).toBe(true)
  })

  it('插槽内容照常渲染,与说明并存', () => {
    const w = mount(InkEmpty, { props: { text: '说明' }, slots: { default: '<button class="cta">去取</button>' } })
    expect(w.text()).toContain('说明')
    expect(w.find('button.cta').exists()).toBe(true)
  })
})
