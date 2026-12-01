// 节日活动(§17「春节/新年」「鸡年大吉」等节庆档期)。
//
// 现实日期驱动、UTC 日界(与 quiz/signin 同一条日界 core/daily):
//   · 每个节日给出「年 → 档期起点(公历月/日)」的表 —— 春节/中秋是农历,其公历落点逐年不同,
//     故用一张明确的年表(2023~2032)而非运行时算农历;周年庆典是固定公历档期。
//   · 非档期绝不出现:activeFestival 落空,产出加成回 1,UI 入口不渲染。
//   · 档期内两条收益:① 灵石产出加成(接入 loot.afterWin 的 stone 乘区,限时、有界);
//     ② 每日赐福 + 档期专属兑换(折价换档期法器/道韵/残页),都走 stoneByTier 一把尺。
// 本文件只放纯函数与常量,store 动作在 stores/activities.ts。

import { dayNumberOf, DAY_MS } from './daily'

/** 每日赐福:灵石 n 口径(经 stoneByTier 折算) */
export const FESTIVAL_GIFT_N = 30
/** 每日赐福:道韵 */
export const FESTIVAL_GIFT_WUDAO = 12

export interface FestivalExchange {
  name: string
  /** 兑换价 n(经 stoneByTier 折算) */
  costN: number
  wudao: number
  pages: number
  pageRank: number
  /** 档期法器保底品质档 */
  equipRank: number
  desc: string
}

export interface FestivalDef {
  id: string
  name: string
  /** 档期持续天数(含起日) */
  days: number
  /** 档期灵石产出加成倍率(≥1) */
  stoneMult: number
  desc: string
  /** 每年档期起点(UTC):年 → [月(1-12), 日];未列年份即当年不办 */
  starts: Record<number, [number, number]>
  exchange: FestivalExchange
}

/** 固定公历档期的年表(周年庆典每年同一日) */
function yearly(month: number, day: number, from = 2023, to = 2032): Record<number, [number, number]> {
  const out: Record<number, [number, number]> = {}
  for (let y = from; y <= to; y++) out[y] = [month, day]
  return out
}

export const FESTIVALS: readonly FestivalDef[] = [
  {
    id: 'spring',
    name: '春节',
    days: 7,
    stoneMult: 1.5,
    desc: '爆竹声中一岁除 —— 档期内灵石产出加成,每日赐福,并可以灵石换新春法器。',
    // 春节(农历正月初一)逐年公历落点
    starts: {
      2023: [1, 22], 2024: [2, 10], 2025: [1, 29], 2026: [2, 17], 2027: [2, 6],
      2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23], 2032: [2, 11]
    },
    exchange: { name: '新春赐福', costN: 60, wudao: 40, pages: 3, pageRank: 2, equipRank: 3, desc: '以灵石换新春法器、道韵与残页' }
  },
  {
    id: 'midautumn',
    name: '中秋',
    days: 3,
    stoneMult: 1.4,
    desc: '月满中天 —— 档期内灵石产出加成,每日赐福,并可以灵石换广寒法器。',
    // 中秋(农历八月十五)逐年公历落点
    starts: {
      2023: [9, 29], 2024: [9, 17], 2025: [10, 6], 2026: [9, 25], 2027: [9, 15],
      2028: [10, 3], 2029: [9, 22], 2030: [9, 12], 2031: [10, 1], 2032: [9, 19]
    },
    exchange: { name: '月满广寒', costN: 45, wudao: 30, pages: 2, pageRank: 2, equipRank: 3, desc: '以灵石换广寒法器、道韵与残页' }
  },
  {
    id: 'anniversary',
    name: '周年庆典',
    days: 7,
    stoneMult: 1.5,
    desc: '归墟华诞 —— 档期内灵石产出加成,每日赐福,并可以灵石换周年法器。',
    starts: yearly(6, 1),
    exchange: { name: '归墟周年', costN: 80, wudao: 50, pages: 3, pageRank: 3, equipRank: 4, desc: '以灵石换周年法器、道韵与残页' }
  }
]

export function festivalById(id: string): FestivalDef | undefined {
  return FESTIVALS.find((f) => f.id === id)
}

/** 某年该节日的档期起点 UTC 日号;当年不办给 null */
export function festivalStartDayOf(def: FestivalDef, year: number): number | null {
  const d = def.starts[year]
  if (!d) return null
  return dayNumberOf(Date.UTC(year, d[0] - 1, d[1]))
}

/** 该 UTC 日号所属的节日(含跨年的上一年档期);非档期给 null */
export function activeFestivalByDay(day: number): FestivalDef | null {
  if (!Number.isFinite(day) || day <= 0) return null
  const year = new Date(day * DAY_MS).getUTCFullYear()
  for (const y of [year, year - 1]) {
    for (const def of FESTIVALS) {
      const start = festivalStartDayOf(def, y)
      if (start !== null && day >= start && day < start + def.days) return def
    }
  }
  return null
}

export function activeFestival(now: number): FestivalDef | null {
  return activeFestivalByDay(dayNumberOf(now))
}

/** 档期灵石产出加成:非档期恒为 1(绝不常驻) */
export function festivalStoneMult(now: number): number {
  return activeFestivalByDay(dayNumberOf(now))?.stoneMult ?? 1
}

/** 档期剩余天数(含今日);非档期给 0 */
export function festivalDaysLeftByDay(day: number): number {
  const def = activeFestivalByDay(day)
  if (!def) return 0
  const year = new Date(day * DAY_MS).getUTCFullYear()
  for (const y of [year, year - 1]) {
    const start = festivalStartDayOf(def, y)
    if (start !== null && day >= start && day < start + def.days) return start + def.days - day
  }
  return 0
}
