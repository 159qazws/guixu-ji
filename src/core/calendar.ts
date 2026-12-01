// 运营日历 —— 活动池轮换的**唯一出口**(纯函数,确定性)。
//
// 定位:把「现在是第几个活动周期、当前轮换出位的是谁、常驻位有哪些」一次算清,
// 供活动面板展示与服务端 /api/calendar 公开口复用。**不写任何 store,不产出任何数值**。
//
// 日界纪律:复用 core/daily 的北京日号(dayNumberOf)—— 全项目唯一时区口径,
// 谁都不许另造第二套。周期由日号整除派生,故同一周期内必得同值、跨周期进位。

import { dayNumberOf } from '@/core/daily'
import { alwaysSlotDefs, rotateSlotDefs, type ActivityDef } from '@/data/activityPool'

/** 轮换周期长度(北京日):一个周期轮换出一位 */
export const ROTATION_PERIOD_DAYS = 7

/**
 * 运营日历的起算日(北京日号):本功能上线时所处的那个轮换周期,即第 1 期。
 * 2026-10-15 是上线当周（10-15 ~ 10-21）的首日 —— 在此之前的期号一律按第 1 期兜底,
 * 编号不再随 Unix 纪元一起涨成「第 2963 期」这种玩家看不懂的数字。
 */
export const CALENDAR_FIRST_PERIOD_START_DAY = dayNumberOf(Date.parse('2026-10-15T00:00:00+08:00'))

/** 起算日所在的绝对周期序号(仅内部折算,不对外暴露) */
const FIRST_PERIOD_RAW_INDEX = Math.floor(CALENDAR_FIRST_PERIOD_START_DAY / ROTATION_PERIOD_DAYS)

/** 当前北京日所处的轮换周期序号(自运营起算:第 1 期 = 上线周期) */
export function periodIndexOf(now: number): number {
  const raw = Math.floor(dayNumberOf(now) / ROTATION_PERIOD_DAYS)
  return Math.max(1, raw - FIRST_PERIOD_RAW_INDEX + 1)
}

/** 本期在日历中的起止日(自运营起算、含首含尾):第 1 期 = 第 1~7 日 */
export function periodBounds(now: number): { startDay: number; endDay: number } {
  const idx = periodIndexOf(now)
  return {
    startDay: (idx - 1) * ROTATION_PERIOD_DAYS + 1,
    endDay: idx * ROTATION_PERIOD_DAYS
  }
}

/** 当前轮换出位的活动(无轮换位数据回 null);第 1 期出位表内第一项 */
export function activeRotation(now: number): ActivityDef | null {
  const rot = rotateSlotDefs()
  if (rot.length === 0) return null
  return rot[(periodIndexOf(now) - 1) % rot.length]
}

/** 全部常驻活动位 */
export function alwaysActivities(): ActivityDef[] {
  return alwaysSlotDefs()
}

/** 运营日历视图(供面板与服务端公开口):周期信息 + 常驻位 + 当前轮换位 */
export interface CalendarView {
  now: number
  rotationPeriodDays: number
  periodIndex: number
  periodStartDay: number
  periodEndDay: number
  always: ActivityDef[]
  rotate: ActivityDef | null
}

export function calendarView(now: number): CalendarView {
  const b = periodBounds(now)
  return {
    now,
    rotationPeriodDays: ROTATION_PERIOD_DAYS,
    periodIndex: periodIndexOf(now),
    periodStartDay: b.startDay,
    periodEndDay: b.endDay,
    always: alwaysActivities(),
    rotate: activeRotation(now),
  }
}
