import { describe, expect, it } from 'vitest'
import {
  ROTATION_PERIOD_DAYS, CALENDAR_FIRST_PERIOD_START_DAY,
  periodIndexOf, periodBounds, activeRotation, alwaysActivities, calendarView
} from '@/core/calendar'
import { alwaysSlotDefs, rotateSlotDefs } from '@/data/activityPool'
import { dayStartOf, DAY_MS } from '@/core/daily'

// 运营日历:周期判定必须**确定性** —— 同一周期内必得同值,跨周期进位;
// 轮换出位只能落在登记过的轮换位里,绝不凭空造活动。

const T = 1_800_000_000_000

describe('运营日历:周期确定性', () => {
  it('同一周期内取同值、跨周期进位', () => {
    const idx = periodIndexOf(T)
    // 同一周期内的任意时刻:取同值
    const within = periodIndexOf(T + 1000)
    expect(within).toBe(idx)
    // 推整整一个周期(按日号对齐)后必进位
    const nextWeek = T + ROTATION_PERIOD_DAYS * DAY_MS
    expect(periodIndexOf(nextWeek)).toBe(idx + 1)
  })

  it('自运营起算:上线周期即第 1 期,且第 1 期 = 第 1~7 日', () => {
    const launch = dayStartOf(CALENDAR_FIRST_PERIOD_START_DAY)
    expect(periodIndexOf(launch)).toBe(1)
    expect(periodBounds(launch)).toEqual({ startDay: 1, endDay: ROTATION_PERIOD_DAYS })
    // 起算日之前(旧号/补测时间)也兜底为第 1 期,不出现 0 或负期号
    expect(periodIndexOf(launch - 30 * DAY_MS)).toBe(1)
  })

  it('periodBounds 与序号自洽', () => {
    const idx = periodIndexOf(T)
    const b = periodBounds(T)
    expect(b.startDay).toBe((idx - 1) * ROTATION_PERIOD_DAYS + 1)
    expect(b.endDay).toBe(idx * ROTATION_PERIOD_DAYS)
    // 期号与日号同一把尺:相邻两期首尾相接,不重不漏
    const next = periodBounds(T + ROTATION_PERIOD_DAYS * DAY_MS)
    expect(next.startDay).toBe(b.endDay + 1)
  })
})

describe('运营日历:轮换出位', () => {
  it('轮换位非空时,出位活动必在登记表内', () => {
    const rot = rotateSlotDefs()
    expect(rot.length).toBeGreaterThan(0)
    const active = activeRotation(T)
    expect(active).not.toBeNull()
    expect(rot.map((r) => r.id)).toContain(active!.id)
  })

  it('跨周期时轮换位会切换(多于一档时)', () => {
    const rot = rotateSlotDefs()
    if (rot.length < 2) return
    const a = activeRotation(T)!
    const b = activeRotation(T + ROTATION_PERIOD_DAYS * DAY_MS)!
    expect(a.id).not.toBe(b.id)
  })

  it('常驻位等于表内 always 项', () => {
    expect(alwaysActivities().map((a) => a.id)).toEqual(alwaysSlotDefs().map((a) => a.id))
  })
})

describe('运营日历:视图出口', () => {
  it('calendarView 各字段与子查询一致', () => {
    const v = calendarView(T)
    const b = periodBounds(T)
    expect(v.periodIndex).toBe(periodIndexOf(T))
    expect(v.periodStartDay).toBe(b.startDay)
    expect(v.periodEndDay).toBe(b.endDay)
    expect(v.rotationPeriodDays).toBe(ROTATION_PERIOD_DAYS)
    expect(v.always.map((a) => a.id)).toEqual(alwaysActivities().map((a) => a.id))
    expect(v.rotate?.id).toBe(activeRotation(T)?.id ?? null)
  })
})
