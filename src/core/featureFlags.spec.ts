import { describe, expect, it, beforeEach } from 'vitest'
import { FLAG_SPECS, FLAG_BY_KEY, flag, applyFeatureFlags, clearFeatureFlags, flagSnapshot } from '@/core/featureFlags'

// 功能开关:整表替换 + 白名单过滤 + 默认回落。
// 与 remoteConfig 同一套纪律 —— 未声明的开关不许被开,未知 key / 非布尔值一律忽略。

describe('功能开关:默认与回落', () => {
  beforeEach(() => clearFeatureFlags())

  it('未覆盖时每个开关都取 spec 的默认值', () => {
    const snap = flagSnapshot()
    for (const s of FLAG_SPECS) expect(snap[s.key]).toBe(s.def)
  })

  it('未知 key 一律 false(未声明的开关不允许默认开)', () => {
    expect(flag('nope.notDeclared')).toBe(false)
  })

  it('clearFeatureFlags 把整表打回默认', () => {
    applyFeatureFlags({ 'content.season': true })
    expect(flag('content.season')).toBe(true)
    clearFeatureFlags()
    expect(flag('content.season')).toBe(FLAG_BY_KEY['content.season'].def)
    expect(flag('content.season')).toBe(true)
  })
})

describe('功能开关:整表替换与白名单', () => {
  beforeEach(() => clearFeatureFlags())

  it('再次 apply 是整表替换:上一次的覆盖不复存在', () => {
    applyFeatureFlags({ 'content.season': true, 'content.activityPool': true })
    const applied = applyFeatureFlags({ 'content.postgame': false })
    expect(applied).toEqual(['content.postgame'])
    expect(flag('content.season')).toBe(true)    // 整表替换后回落默认(def=true)
    expect(flag('content.activityPool')).toBe(true)
    expect(flag('content.postgame')).toBe(false)
  })

  it('未知 key 与非布尔值被忽略,不计入生效列表', () => {
    const applied = applyFeatureFlags({ 'nope.x': true, 'content.season': 'yes', 'content.postgame': 0 })
    expect(applied).toEqual([])
    expect(flag('content.season')).toBe(true)
  })

  it('非对象输入不炸(数组 / null / 字符串),整表回默认', () => {
    applyFeatureFlags({ 'content.season': true })
    for (const bad of [null, undefined, [], 'oops', 42]) {
      expect(applyFeatureFlags(bad)).toEqual([])
      expect(flag('content.season')).toBe(true)
    }
  })

  it('生效列表只收真正被写入的 key', () => {
    const applied = applyFeatureFlags({ 'content.postgame': true, 'content.season': false, 'content.activityPool': true })
    expect(new Set(applied)).toEqual(new Set(['content.postgame', 'content.season', 'content.activityPool']))
  })
})
