// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import GxRing from './GxRing.vue'
import GxBars from './GxBars.vue'
import GxSparkline from './GxSparkline.vue'
import GxVersus from './GxVersus.vue'
import GxFlow from './GxFlow.vue'
import GxRadar from './GxRadar.vue'
import GxWheel from './GxWheel.vue'
import GxLadder from './GxLadder.vue'

/**
 * 图像化组件组的渲染级测试。
 *
 * 只钉三件事:
 *  · 读数正确(归一 / 取整 / 缺省不编数);
 *  · 无障碍面(role / aria-valuenow / aria-label 说得出图上是什么);
 *  · 状态面(loading 骨架、空数据不画假线、不可点节点不占焦点)。
 *
 * 不测颜色与像素 —— 色值只走令牌,断言具体色号等于把设计稿抄进测试。
 */

describe('GxRing · 环形进度', () => {
  it('夹取 0..1,并把百分比写进 aria-valuenow', () => {
    const w = mount(GxRing, { props: { value: 1.4, label: '本境' } })
    expect(w.attributes('role')).toBe('progressbar')
    expect(w.attributes('aria-valuenow')).toBe('100')
    expect(w.text()).toContain('100%')
    const w2 = mount(GxRing, { props: { value: -0.2, label: '本境' } })
    expect(w2.attributes('aria-valuenow')).toBe('0')
  })

  it('弧长按比例走:半满时 dashoffset 是周长的一半', () => {
    const size = 64
    const thickness = 3
    const w = mount(GxRing, { props: { value: 0.5, label: '半', size, thickness } })
    const arc = w.find('.gx-ring-arc')
    const circumference = 2 * Math.PI * ((size - thickness) / 2)
    expect(Number(arc.attributes('stroke-dashoffset'))).toBeCloseTo(circumference / 2, 5)
  })

  it('loading 只标 aria-busy,不改读数', () => {
    const w = mount(GxRing, { props: { value: 0.3, label: '取数', loading: true } })
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.attributes('aria-valuenow')).toBe('30')
  })
})

describe('GxBars · 对比条', () => {
  const rows = [
    { key: 'a', label: '甲', value: 10, display: '10' },
    { key: 'b', label: '乙', value: 5, display: '5' },
    { key: 'c', label: '丙', value: 0, display: '0' }
  ]

  it('条长按最大值归一,零值不画条', () => {
    const w = mount(GxBars, { props: { rows, label: '对比' } })
    const fills = w.findAll('.gx-bar-fill')
    expect(fills).toHaveLength(3)
    expect((fills[0].element as HTMLElement).style.width).toBe('100%')
    expect((fills[1].element as HTMLElement).style.width).toBe('50%')
    expect((fills[2].element as HTMLElement).style.width).toBe('0%')
    expect(w.text()).toContain('10')
    expect(w.text()).toContain('0')
  })

  it('loading 出骨架且不摆数字', () => {
    const w = mount(GxBars, { props: { rows, label: '对比', loading: true } })
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.findAll('.gx-bar-row.is-skeleton').length).toBe(rows.length)
    expect(w.text()).not.toContain('甲')
  })

  it('组级 aria-label 把每行读数念出来', () => {
    const w = mount(GxBars, { props: { rows, label: '对比' } })
    expect(w.attributes('aria-label')).toContain('甲 10')
  })
})

describe('GxSparkline · 走势', () => {
  it('不足两点只报采样中,不画假线', () => {
    const w = mount(GxSparkline, { props: { values: [7], label: '修为' } })
    expect(w.text()).toContain('采样中')
    expect(w.find('.gx-spark-line').exists()).toBe(false)
  })

  it('两点起画线,点数与采样数一致', () => {
    const w = mount(GxSparkline, { props: { values: [1, 3, 2, 5], label: '修为' } })
    const line = w.find('.gx-spark-line')
    expect(line.exists()).toBe(true)
    expect((line.attributes('points') ?? '').trim().split(/\s+/)).toHaveLength(4)
    expect(w.text()).toContain('5')
  })

  it('只留最近 48 点', () => {
    const many = Array.from({ length: 60 }, (_, i) => i)
    const w = mount(GxSparkline, { props: { values: many, label: '修为' } })
    expect((w.find('.gx-spark-line').attributes('points') ?? '').trim().split(/\s+/)).toHaveLength(48)
    expect(w.text()).toContain('近 48 次采样')
  })
})

describe('GxVersus · 双方对比', () => {
  it('气血与身法各自按较大一方归一', () => {
    const w = mount(GxVersus, {
      props: {
        leftName: '我方', rightName: '妖兽',
        leftHp: 100, rightHp: 50,
        leftSpeed: 3, rightSpeed: 6,
        playerFirst: false, playerHpPct: 0.4
      }
    })
    const fills = w.findAll('.gx-versus-fill')
    expect((fills[0].element as HTMLElement).style.width).toBe('100%')
    expect((fills[1].element as HTMLElement).style.width).toBe('50%')
    expect((fills[2].element as HTMLElement).style.width).toBe('50%')
    expect((fills[3].element as HTMLElement).style.width).toBe('100%')
    expect(w.text()).toContain('敌方先手')
    expect(w.text()).toContain('收场 40%')
  })
})

describe('GxFlow · 流程步进', () => {
  const steps = [
    { id: 's1', label: '甲', state: 'done' as const },
    { id: 's2', label: '乙', state: 'current' as const, hint: '战斗' },
    { id: 's3', label: '丙', state: 'todo' as const }
  ]

  it('分档落在节点上,已过有勾', () => {
    const w = mount(GxFlow, { props: { steps, label: '路线' } })
    const nodes = w.findAll('.gx-flow-step')
    expect(nodes[0].classes()).toContain('is-done')
    expect(nodes[1].classes()).toContain('is-current')
    expect(nodes[2].classes()).toContain('is-todo')
    expect(w.find('.gx-flow-check').exists()).toBe(true)
  })

  it('点节点只报 id,不自己改状态', async () => {
    const w = mount(GxFlow, { props: { steps, label: '路线' } })
    await w.findAll('.gx-flow-node')[1].trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['s2'])
  })

  it('不可点节点渲染成 div,不占 Tab 焦点', () => {
    const w = mount(GxFlow, { props: { steps: [{ ...steps[0], clickable: false }], label: '路线' } })
    expect(w.find('.gx-flow-node').element.tagName).toBe('DIV')
  })
})

describe('GxWheel · 环形分段', () => {
  const segs = [
    { key: 'a', label: '甲', tone: 'sunset' as const, hint: '一' },
    { key: 'b', label: '乙', hint: '二' },
    { key: 'c', label: '丙' }
  ]

  it('每段一条弧、一个标签,当前段亮起', () => {
    const w = mount(GxWheel, { props: { segments: segs, label: '环', activeKey: 'b' } })
    expect(w.findAll('.gx-wheel-seg')).toHaveLength(3)
    expect(w.findAll('.gx-wheel-label')).toHaveLength(3)
    expect(w.findAll('.gx-wheel-seg.is-active')).toHaveLength(1)
    expect(w.find('.gx-wheel-center').text()).toBe('乙')
  })

  it('aria-label 念当前段与段数', () => {
    const w = mount(GxWheel, { props: { segments: segs, label: '环', activeKey: 'c' } })
    expect(w.find('.gx-wheel-svg').attributes('aria-label')).toBe('环:当前 丙,共 3 段')
  })

  it('悬停换读数,离开回到当前段', async () => {
    const w = mount(GxWheel, { props: { segments: segs, label: '环', activeKey: 'b' } })
    expect(w.find('.gx-wheel-readout').text()).toBe('乙 · 二')
    await w.findAll('.gx-wheel-seg')[2].trigger('pointerenter')
    expect(w.find('.gx-wheel-readout').text()).toBe('丙')
    await w.findAll('.gx-wheel-seg')[2].trigger('pointerleave')
    expect(w.find('.gx-wheel-readout').text()).toBe('乙 · 二')
  })
})

describe('GxLadder · 层阶', () => {
  const steps = [
    { key: 1, label: '第 1 层', state: 'done' as const },
    { key: 2, label: '第 2 层', state: 'current' as const, hint: '续登起点' },
    { key: 10, label: '第 10 层', state: 'todo' as const, guardian: true, hint: '守将' }
  ]

  it('状态落在行上,守将行单独标出', () => {
    const w = mount(GxLadder, { props: { steps, label: '层阶' } })
    const rows = w.findAll('.gx-ladder-row')
    expect(rows[0].classes()).toContain('is-done')
    expect(rows[1].classes()).toContain('is-current')
    expect(rows[2].classes()).toContain('is-todo')
    expect(rows[2].classes()).toContain('is-guardian')
  })

  it('当前行挂 aria-current,组名把每层状态念出来', () => {
    const w = mount(GxLadder, { props: { steps, label: '层阶' } })
    expect(w.findAll('.gx-ladder-row')[1].attributes('aria-current')).toBe('step')
    expect(w.attributes('aria-label')).toContain('第 2 层 当前')
    expect(w.attributes('aria-label')).toContain('第 10 层 未至，守将')
  })
})

describe('GxRadar · 四维雷达', () => {
  it('顶点数等于轴数,标签与 chips 同数', () => {
    const axes = [
      { key: 'atk', label: '攻', value: 100 },
      { key: 'def', label: '防', value: 50 },
      { key: 'hp', label: '血', value: 10000 },
      { key: 'spd', label: '速', value: 10 }
    ]
    const w = mount(GxRadar, { props: { axes, label: '道体四维' } })
    expect((w.find('.gx-radar-shape').attributes('points') ?? '').trim().split(/\s+/)).toHaveLength(4)
    expect(w.findAll('.gx-radar-label')).toHaveLength(4)
    expect(w.findAll('.gx-radar-chip')).toHaveLength(4)
    expect(w.find('.gx-radar-svg').attributes('aria-label')).toBe('道体四维:攻 100,防 50,血 10,000,速 10')
  })

  it('对数刻度:气血远大于攻击时,两者半径仍分得开', () => {
    const w = mount(GxRadar, {
      props: {
        axes: [
          { key: 'atk', label: '攻', value: 100 },
          { key: 'hp', label: '血', value: 10000 }
        ]
      }
    })
    const pts = (w.find('.gx-radar-shape').attributes('points') ?? '').trim().split(/\s+/).map((p) => Number(p.split(',')[1]))
    // 两轴:攻在正上方(y = 96 - r),血在正下方(y = 96 + r)
    // 攻 r = 64 * log10(101)/log10(10001) ≈ 32.06 —— 没被气血压成 0;血顶到 r = 64
    expect(Math.abs(pts[0] - (96 - 64 * Math.log10(101) / Math.log10(10001)))).toBeLessThan(0.5)
    expect(Math.abs(pts[1] - 160)).toBeLessThan(0.5)
  })
})
