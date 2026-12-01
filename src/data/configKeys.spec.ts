import { describe, expect, it } from 'vitest'
import { CONFIG_BY_KEY, CONFIG_SPECS, clampConfigValue } from './configKeys'
import { AD_DAILY_LIMIT, AD_STONE_N } from './constants'

// 数值白名单是「后台能改什么」的唯一凭据：表本身自洽、夹取边界正确，
// 才谈得上后台改不坏游戏。
describe('configKeys 数值白名单', () => {
  it('spec 表自洽：key 唯一、min ≤ def ≤ max、step > 0', () => {
    const seen = new Set<string>()
    for (const s of CONFIG_SPECS) {
      expect(seen.has(s.key)).toBe(false)
      seen.add(s.key)
      expect(s.min).toBeLessThanOrEqual(s.def)
      expect(s.def).toBeLessThanOrEqual(s.max)
      expect(s.step).toBeGreaterThan(0)
    }
    expect(Object.keys(CONFIG_BY_KEY).length).toBe(CONFIG_SPECS.length)
  })

  it('广告类默认值直接取自 constants，不另写一份', () => {
    expect(CONFIG_BY_KEY.adStoneN.def).toBe(AD_STONE_N)
    expect(CONFIG_BY_KEY.adDailyLimit.def).toBe(AD_DAILY_LIMIT)
  })

  it('clampConfigValue：未知 key / 非法值回 null', () => {
    expect(clampConfigValue('nope', 1)).toBeNull()
    expect(clampConfigValue('stoneRate', 'abc')).toBeNull()
    expect(clampConfigValue('stoneRate', Number.NaN)).toBeNull()
    expect(clampConfigValue('stoneRate', Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('clampConfigValue：合法值原样，越界夹到 [min,max]', () => {
    expect(clampConfigValue('stoneRate', 2.5)).toBe(2.5)
    expect(clampConfigValue('stoneRate', -1)).toBe(0)
    expect(clampConfigValue('stoneRate', 999)).toBe(100)
    expect(clampConfigValue('expRate', 0)).toBe(0.1) // expRate 下限 0.1
    expect(clampConfigValue('adDailyLimit', 3.9)).toBe(3.9) // 只夹不改整
  })
})
