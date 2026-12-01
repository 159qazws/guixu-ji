import { describe, expect, it } from 'vitest'
import {
  dayNumberOf, dailyResetPoints,
  fieldBossRefreshesOn, sectTaskRefreshesOn, isWeeklyPillReset
} from './daily'

// §20.1 每日重置点:全部走项目唯一的北京时间日界/钟面口径,不另造时区源。
// 2026-10-05 恰为周一,用作「北京钟点 + 星期」双重锚点。

/** 北京 2026-10-05(周一)12:00 的真实时刻 */
const MON_NOON = Date.UTC(2026, 9, 5, 4, 0, 0)

describe('§20.1 每日重置点判定', () => {
  it('世界 BOSS:次数按北京 0 点重置(与日界同源)', () => {
    const bj2359 = Date.UTC(2026, 9, 5, 15, 59, 0) // 北京 2026-10-05 23:59
    const bj0000 = Date.UTC(2026, 9, 5, 16, 0, 0)  // 北京 2026-10-06 00:00
    expect(dailyResetPoints(bj0000, dayNumberOf(bj2359)).worldBoss).toBe(true)
    expect(dailyResetPoints(bj0000, dayNumberOf(bj0000)).worldBoss).toBe(false)
  })

  it('野外 BOSS 周一/周五;门派任务周二/周六', () => {
    expect(fieldBossRefreshesOn(1)).toBe(true)
    expect(fieldBossRefreshesOn(5)).toBe(true)
    expect(fieldBossRefreshesOn(0)).toBe(false)
    expect(sectTaskRefreshesOn(2)).toBe(true)
    expect(sectTaskRefreshesOn(6)).toBe(true)
    expect(sectTaskRefreshesOn(3)).toBe(false)
  })

  it('周一的消费点:跨日 + 丹药周重置', () => {
    expect(isWeeklyPillReset(dayNumberOf(MON_NOON) - 1, MON_NOON)).toBe(true)
    // 非周一不重置
    expect(isWeeklyPillReset(dayNumberOf(Date.UTC(2026, 9, 6, 0, 0)) - 1, Date.UTC(2026, 9, 6, 0, 0))).toBe(false)
  })

  it('dailyResetPoints 一次给全:跨日/世界 BOSS/野外/门派/丹药', () => {
    const p = dailyResetPoints(MON_NOON, dayNumberOf(MON_NOON) - 1)
    expect(p).toEqual({ daily: true, worldBoss: true, fieldBoss: true, sectTask: false, pillWeekly: true })
    // 同一日(未跨日)则 daily 为 false
    expect(dailyResetPoints(MON_NOON, dayNumberOf(MON_NOON)).daily).toBe(false)
  })
})
