import { describe, expect, it } from 'vitest'
import {
  ANIM_MS,
  AnimGovernor,
  applyAnimTier,
  clampAnimMs,
  resolveAnimTier
} from './anim'

function makeGovernor() {
  let now = 0
  const governor = new AnimGovernor(() => now)
  return {
    governor,
    tick(ms: number) { now += ms },
    at(ms: number) { now = ms }
  }
}

describe('AnimGovernor · 优先级与合并', () => {
  it('高优先级可以抢占低优先级,低优先级不能抢高优先级', () => {
    const { governor, tick } = makeGovernor()
    expect(governor.request('fx', { priority: 'ambient', duration: ANIM_MS.slow })).toBe(true)
    tick(40)
    expect(governor.request('fx', { priority: 'critical', duration: ANIM_MS.scene })).toBe(true)
    expect(governor.request('fx', { priority: 'ambient', duration: ANIM_MS.fast })).toBe(false)
  })

  it('同通道同级连发按冷却合并,不会叠加', () => {
    const { governor, tick } = makeGovernor()
    expect(governor.request('hit', { priority: 'feedback', duration: ANIM_MS.hit, cooldown: 120 })).toBe(true)
    tick(50)
    expect(governor.request('hit', { priority: 'feedback', duration: ANIM_MS.hit, cooldown: 120 })).toBe(false)
    tick(80)
    expect(governor.request('hit', { priority: 'feedback', duration: ANIM_MS.hit, cooldown: 120 })).toBe(true)
  })

  it('通道过期后自动可再播,不需要手动收尾', () => {
    const { governor, tick } = makeGovernor()
    expect(governor.request('scene', { duration: 300 })).toBe(true)
    expect(governor.isActive('scene')).toBe(true)
    tick(301)
    expect(governor.isActive('scene')).toBe(false)
    expect(governor.request('scene', { duration: 300 })).toBe(true)
  })

  it('时长被夹在 200~1500ms,短动画不会短到看不见', () => {
    const { governor } = makeGovernor()
    governor.request('tiny', { duration: 30 })
    expect(governor.remaining('tiny')).toBe(200)
    governor.request('long', { duration: 9000 })
    expect(governor.remaining('long')).toBe(1500)
  })

  it('高频轰炸只留一个占位,不膨胀', () => {
    const { governor } = makeGovernor()
    let accepted = 0
    for (let i = 0; i < 800; i++) {
      if (governor.request('battle-hit', { priority: 'feedback', duration: ANIM_MS.hit, cooldown: 120 })) accepted++
    }
    expect(accepted).toBe(1)
    expect(governor.size).toBe(1)
  })

  it('reset 清空占位与冷却', () => {
    const { governor } = makeGovernor()
    governor.request('a', { duration: 300 })
    governor.reset()
    expect(governor.size).toBe(0)
    expect(governor.request('a', { duration: 300 })).toBe(true)
  })

  it('clampAnimMs 对非法值回落到基础时长', () => {
    expect(clampAnimMs(Number.NaN)).toBe(ANIM_MS.base)
    expect(clampAnimMs(Number.POSITIVE_INFINITY)).toBe(ANIM_MS.base)
  })
})

describe('动效档位 · 低端自动降级', () => {
  it('系统减少动效 → off', () => {
    expect(resolveAnimTier({ reducedMotion: true })).toBe('off')
  })

  it('省流 / 低内存 / 双核 → lite', () => {
    expect(resolveAnimTier({ saveData: true })).toBe('lite')
    expect(resolveAnimTier({ memoryGb: 4 })).toBe('lite')
    expect(resolveAnimTier({ cores: 2 })).toBe('lite')
  })

  it('常规设备 → full', () => {
    expect(resolveAnimTier({ cores: 8, memoryGb: 8 })).toBe('full')
    expect(resolveAnimTier({})).toBe('full')
  })

  it('applyAnimTier 把档位落到 html 类与 data 属性上', () => {
    // core 单测跑在 node 环境,不依赖 jsdom:只需 classList/dataset 两个面
    const classes = new Set<string>()
    const root = {
      classList: {
        toggle(name: string, on: boolean) {
          if (on) classes.add(name)
          else classes.delete(name)
        }
      },
      dataset: {} as Record<string, string>
    } as unknown as HTMLElement

    applyAnimTier('lite', root)
    expect(classes.has('anim-lite')).toBe(true)
    expect(root.dataset.animTier).toBe('lite')

    applyAnimTier('off', root)
    expect(classes.has('anim-lite')).toBe(false)
    expect(classes.has('anim-off')).toBe(true)
    expect(root.dataset.animTier).toBe('off')

    applyAnimTier('full', root)
    expect(classes.has('anim-lite')).toBe(false)
    expect(classes.has('anim-off')).toBe(false)
    expect(root.dataset.animTier).toBe('full')
  })
})
