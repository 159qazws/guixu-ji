import { beforeEach, describe, expect, it } from 'vitest'
import { applyRemoteConfig, cfg, clearRemoteConfig, configSnapshot } from './remoteConfig'
import { CONFIG_SPECS } from '@/data/configKeys'

// 客户端落地层：把服务端覆盖表落到内存，并保证「不覆盖 = 与从前逐位一致」。
describe('remoteConfig 客户端落地层', () => {
  beforeEach(() => clearRemoteConfig())

  it('初始态：每个 key 都是 constants 默认值', () => {
    const snap = configSnapshot()
    for (const s of CONFIG_SPECS) expect(snap[s.key]).toBe(s.def)
  })

  it('applyRemoteConfig：写入覆盖并返回生效的 key', () => {
    const applied = applyRemoteConfig({ stoneRate: 2, dropRate: 3 })
    expect(applied.sort()).toEqual(['dropRate', 'stoneRate'])
    expect(cfg('stoneRate')).toBe(2)
    expect(cfg('dropRate')).toBe(3)
  })

  it('整表替换：第二次应用会清掉上一次的覆盖', () => {
    applyRemoteConfig({ stoneRate: 2, dropRate: 3 })
    applyRemoteConfig({ stoneRate: 5 })
    expect(cfg('stoneRate')).toBe(5)
    expect(cfg('dropRate')).toBe(CONFIG_SPECS.find((s) => s.key === 'dropRate')!.def)
  })

  it('越界值被夹取，未知 key 被忽略', () => {
    const applied = applyRemoteConfig({ stoneRate: 999, notAKey: 5 })
    expect(applied).toEqual(['stoneRate'])
    expect(cfg('stoneRate')).toBe(100)
    expect(configSnapshot().notAKey).toBeUndefined()
  })

  it('非对象入参不抛，且把表打回默认', () => {
    applyRemoteConfig({ stoneRate: 2 })
    expect(applyRemoteConfig(null)).toEqual([])
    expect(cfg('stoneRate')).toBe(CONFIG_SPECS.find((s) => s.key === 'stoneRate')!.def)
    expect(applyRemoteConfig([1, 2])).toEqual([])
    expect(applyRemoteConfig('x')).toEqual([])
  })

  it('cfg 读未知 key 回 0（不静默回 1 那种像合法值的数）', () => {
    expect(cfg('nope')).toBe(0)
  })

  it('clearRemoteConfig：关云功能即打回默认，不残留运营改过的倍率', () => {
    applyRemoteConfig({ expRate: 7 })
    clearRemoteConfig()
    expect(cfg('expRate')).toBe(1)
  })
})
