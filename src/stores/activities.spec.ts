import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { useActivities } from './activities'
import { useResources } from './resources'
import { useGame } from './game'
import { dayNumberOf, DAY_MS, TZ_OFFSET_MS } from '@/core/daily'
import { stoneByTier } from '@/core/formulas'
import { gn, gnValue } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { afterWin } from '@/core/loot'
import { REGIONS } from '@/data/regions'
import {
  PIG_DAILY_CAP_N, PIG_DEPOSIT_RATE, PIG_STAGES, pigAllowedN, pigDepositN, pigOpenReward, pigStageOf
} from '@/core/piggy'
import {
  MYSTERY_REROLL_PER_DAY, mysteryOpenAt, mysteryOpenOn, mysteryShelf, type MysteryGood
} from '@/core/mystery'
import {
  activeFestival, festivalDaysLeftByDay, festivalStoneMult, FESTIVALS
} from '@/core/festivals'

/**
 * §17 活动系统:福猪储蓄 / 神秘商店 / 节日档期。
 * 覆盖:存入比例与每日上限(到顶不再涨)、取回奖励、神秘商店当日确定性与售罄、
 * 节日档期内外的日期判定、跨日(离线)不重复领取、坏档自愈、防通胀倍数断言。
 */

// 北京日号:(4 + day) % 7 = 星期(1970-01-01 为周四)
const DAY = 20000
const T0 = DAY * DAY_MS - TZ_OFFSET_MS
/** 星期六(20001 → 北京星期 6) */
const SAT_DAY = 20001
const SAT = SAT_DAY * DAY_MS
/** 星期三(20005 → 北京星期 3) */
const WED = 20005 * DAY_MS

// 2026 春节档期起点(公历 2/17),与 festivals 年表一致
const SPRING = Date.UTC(2026, 1, 17)
const SPRING_DAY = dayNumberOf(SPRING)
/** 一个四野无节庆的普通日子(2026-06-15,避开周年 6/1~6/7) */
const PLAIN = Date.UTC(2026, 5, 15)

const unit1 = gnValue(stoneByTier(1, 1))

// ---------- 福猪储蓄:纯函数 ----------

describe('福猪储蓄 · 存入比例与每日上限', () => {
  it('存入 ≈ 日常产出的 PIG_DEPOSIT_RATE(取整误差 ±1)', () => {
    const n = pigDepositN(unit1 * 1000, 1) // 1000 点产出的 3%
    const expected = 1000 * PIG_DEPOSIT_RATE
    expect(n).toBeGreaterThanOrEqual(Math.floor(expected) - 1)
    expect(n).toBeLessThanOrEqual(Math.ceil(expected) + 1)
    expect(PIG_DEPOSIT_RATE).toBeLessThan(0.1) // 「一小撮」:比例必须很小
  })

  it('非正产出不存;每日可存点数硬顶 PIG_DAILY_CAP_N', () => {
    expect(pigDepositN(0, 1)).toBe(0)
    expect(pigDepositN(-100, 1)).toBe(0)
    expect(pigAllowedN(1e9, 1, 0)).toBe(PIG_DAILY_CAP_N)
    expect(pigAllowedN(1e9, 1, PIG_DAILY_CAP_N - 1)).toBe(1)
    expect(pigAllowedN(1e9, 1, PIG_DAILY_CAP_N)).toBe(0)
    expect(pigAllowedN(1e9, 1, 999)).toBe(0)
  })

  it('分档:存满越高档,赠送比例越厚', () => {
    expect(pigStageOf(0)).toBe(0)
    expect(pigStageOf(PIG_STAGES[0].needN - 1)).toBe(0)
    expect(pigStageOf(PIG_STAGES[0].needN)).toBe(1)
    expect(pigStageOf(PIG_STAGES[1].needN)).toBe(2)
    expect(pigStageOf(PIG_STAGES[2].needN)).toBe(3)
    expect(pigStageOf(99999)).toBe(3)
    expect(PIG_STAGES[2].bonusRate).toBeGreaterThan(PIG_STAGES[0].bonusRate)
  })
})

describe('福猪储蓄 · 取回奖励计算', () => {
  it('开启对应档:拿走本金,另赠 bonusRate 折算的点数(石量走 stoneByTier)', () => {
    const r1 = pigOpenReward(1, 1)!
    expect(r1.principalN).toBe(PIG_STAGES[0].needN)
    expect(r1.bonusN).toBe(Math.round(PIG_STAGES[0].needN * PIG_STAGES[0].bonusRate))
    expect(gnValue(r1.stone)).toBeCloseTo(gnValue(stoneByTier(1, r1.principalN + r1.bonusN)), 9)

    const r3 = pigOpenReward(3, 1)!
    expect(r3.bonusN).toBe(Math.round(PIG_STAGES[2].needN * PIG_STAGES[2].bonusRate))
    expect(r3.bonusN).toBeGreaterThan(r1.bonusN)
  })

  it('非法档位给 null', () => {
    expect(pigOpenReward(0, 1)).toBeNull()
    expect(pigOpenReward(4, 1)).toBeNull()
  })
})

// ---------- 神秘商店:纯函数 ----------

const shelfSig = (rows: MysteryGood[]) => rows.map((g) => `${g.key}|${g.name}|${g.qty}`).join(',')

describe('神秘商店 · 开张星期与当日确定性', () => {
  it('只在周末(UTC 周六 / 周日)开张', () => {
    expect(mysteryOpenOn(6)).toBe(true)
    expect(mysteryOpenOn(0)).toBe(true)
    for (const wd of [1, 2, 3, 4, 5]) expect(mysteryOpenOn(wd)).toBe(false)
    expect(mysteryOpenAt(SAT)).toBe(true)
    expect(mysteryOpenAt(WED)).toBe(false)
  })

  it('同日同轮同阶 → 货架完全一致(离线同律)', () => {
    const a = mysteryShelf(SAT_DAY, 0, 3)
    const b = mysteryShelf(SAT_DAY, 0, 3)
    expect(a).toHaveLength(3)
    expect(new Set(a.map((g) => g.key)).size).toBe(3)
    expect(shelfSig(a)).toBe(shelfSig(b))
    expect(a).toEqual(b)
    // 换日 / 换刷新轮次至少有一种会换掉货
    const changed = [1, 2, 3, 4, 5, 6, 7].some((k) => shelfSig(mysteryShelf(SAT_DAY + k, 0, 3)) !== shelfSig(a))
    const rerolled = shelfSig(mysteryShelf(SAT_DAY, 1, 3)) !== shelfSig(a)
    expect(changed || rerolled).toBe(true)
  })

  it('价格一律 stoneByTier 打折:价 < 原价,且比值恒为 0.7', () => {
    for (const g of mysteryShelf(SAT_DAY, 0, 5)) {
      expect(gnValue(g.price)).toBeLessThan(gnValue(g.fullPrice))
      expect(gnValue(g.price) / gnValue(g.fullPrice)).toBeCloseTo(0.7, 6)
    }
  })
})

// ---------- 节日档期:现实日期驱动 ----------

describe('节日档期 · 档期内 / 档期外', () => {
  it('春节档期内命中,档期一过即落空', () => {
    expect(activeFestival(SPRING)?.id).toBe('spring')
    expect(activeFestival(SPRING + 6 * DAY_MS)?.id).toBe('spring') // 第 7 天(含起日)
    expect(activeFestival(SPRING + 7 * DAY_MS)).toBeNull()          // 第 8 天已收
    expect(festivalStoneMult(SPRING)).toBe(1.5)
    expect(festivalDaysLeftByDay(SPRING_DAY)).toBe(7)
    expect(festivalDaysLeftByDay(SPRING_DAY + 6)).toBe(1)
    expect(festivalDaysLeftByDay(dayNumberOf(PLAIN))).toBe(0)
  })

  it('中秋 / 周年各有其档期;非档期绝不出现(加成恒 1)', () => {
    expect(activeFestival(Date.UTC(2025, 9, 6))?.id).toBe('midautumn')
    expect(activeFestival(Date.UTC(2026, 5, 3))?.id).toBe('anniversary')
    expect(activeFestival(PLAIN)).toBeNull()
    expect(festivalStoneMult(PLAIN)).toBe(1)
    expect(FESTIVALS.map((f) => f.id).sort()).toEqual(['anniversary', 'midautumn', 'spring'])
  })
})

// ---------- 防通胀:档期倍数有界 ----------

describe('节庆加成 · 经济倍数断言', () => {
  const region = REGIONS[0]
  const opts = { cultPerSec: 2, expReq: gn(1e3) }

  it('档期只把灵石乘到档期倍率,经验与掉落分毫不动', () => {
    const base = afterWin(region, createRandom(2026), opts)
    const fest = afterWin(region, createRandom(2026), { ...opts, festivalStoneMult: 1.5 })
    const ratio = gnValue(fest.stone) / gnValue(base.stone)
    expect(ratio).toBeGreaterThan(1)
    expect(ratio).toBeLessThanOrEqual(1.5 + 1e-9)
    expect(gnValue(fest.exp)).toBeCloseTo(gnValue(base.exp), 6)
    expect(fest.herb).toBe(base.herb)
    expect(fest.ore).toBe(base.ore)
    expect(JSON.stringify(fest.equipment)).toBe(JSON.stringify(base.equipment))
  })

  it('倍率 1(非档期)与原式逐分不差 —— 加成绝不常驻', () => {
    const plain = afterWin(region, createRandom(7), opts)
    const one = afterWin(region, createRandom(7), { ...opts, festivalStoneMult: 1 })
    expect(gnValue(one.stone)).toBe(gnValue(plain.stone))
    expect(festivalStoneMult(PLAIN)).toBe(1)
  })
})

// ---------- 活动 store:福猪 ----------

describe('活动 store · 福猪储蓄', () => {
  it('按产出自动存入、扣等额灵石、封顶后不再涨、跨日归零重计', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    const game = useGame()
    res.spiritStone = stoneByTier(1, 100000)
    const before = gnValue(res.spiritStone)

    game.track('stonesEarned', 50000) // 模拟挂机累计产出(表外数,不动行囊)
    act.syncPig(T0)
    expect(act.pigDepositedTodayN).toBe(PIG_DAILY_CAP_N)
    expect(act.pigSavedN).toBe(PIG_DAILY_CAP_N)
    expect(before - gnValue(res.spiritStone)).toBeCloseTo(gnValue(stoneByTier(1, PIG_DAILY_CAP_N)), 6)

    // 到顶后再产不再累积
    game.track('stonesEarned', 50000)
    act.syncPig(T0 + 1000)
    expect(act.pigSavedN).toBe(PIG_DAILY_CAP_N)
    expect(act.pigDepositedTodayN).toBe(PIG_DAILY_CAP_N)

    // 跨日:今日上限归零;新一日的产出可再存(仍受上限)
    act.syncPig(T0 + DAY_MS)
    expect(act.pigDepositedTodayN).toBe(0)
    game.track('stonesEarned', 2000)
    act.syncPig(T0 + DAY_MS + 1000)
    expect(act.pigDepositedTodayN).toBe(PIG_DAILY_CAP_N)
  })

  it('灵石不足以扣费时不推进基线,补足后能补存(不凭空多一份)', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    const game = useGame()
    res.spiritStone = gn(0)
    game.track('stonesEarned', 5000)
    act.syncPig(T0)
    expect(act.pigSavedN).toBe(0) // 扣不出费 → 未存入
    res.spiritStone = stoneByTier(1, 10000)
    act.syncPig(T0)
    expect(act.pigSavedN).toBeGreaterThan(0) // 补足后把之前的增量一并结清
  })

  it('开启已满档:归还本金 + 赠送,点数清空、计数 +1;未满不可开', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    const game = useGame()
    res.spiritStone = stoneByTier(1, 100000)
    game.track('stonesEarned', 50000)
    act.syncPig(T0)
    expect(act.pigStage).toBe(2) // 存满 40 点 = 铜猪

    const stoneBefore = gnValue(res.spiritStone)
    const r = act.openPig(T0)
    expect(r.ok).toBe(true)
    expect(r.stage).toBe(2)
    expect(r.bonusN).toBe(Math.round(PIG_STAGES[1].needN * PIG_STAGES[1].bonusRate))
    expect(gnValue(res.spiritStone) - stoneBefore).toBeCloseTo(gnValue(stoneByTier(1, PIG_STAGES[1].needN + r.bonusN!)), 6)
    expect(act.pigSavedN).toBe(0)
    expect(act.pigOpens).toBe(1)
    expect(act.openPig(T0).ok).toBe(false)
  })
})

// ---------- 活动 store:神秘商店 ----------

describe('活动 store · 神秘商店', () => {
  it('周末开张:当日货架确定、买入即售罄、刷新换批并清售罄、刷新次数有上限', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    res.spiritStone = stoneByTier(1, 100000)

    act.ensure(SAT)
    expect(act.mysteryOpen).toBe(true)
    const keys0 = act.mysteryRows.map((g) => g.key)
    expect(keys0).toHaveLength(3)
    // 同日推进时钟不换货
    act.ensure(SAT + 3 * 3600_000)
    expect(act.mysteryRows.map((g) => g.key)).toEqual(keys0)

    const first = act.mysteryRows[0]
    expect(act.buyMystery(first.key, SAT).ok).toBe(true)
    expect(act.isMysterySold(first.key)).toBe(true)
    expect(act.buyMystery(first.key, SAT).ok).toBe(false) // 已售罄

    expect(act.rerollMystery(SAT).ok).toBe(true)
    expect(act.isMysterySold(first.key)).toBe(false) // 换批清售罄
    act.rerollMystery(SAT)
    act.rerollMystery(SAT)
    expect(act.mysteryRerollLeft).toBe(0)
    expect(act.rerollMystery(SAT).ok).toBe(false)
    expect(act.mysteryReroll).toBe(MYSTERY_REROLL_PER_DAY)
  })

  it('平日闭门:货架为空、买与刷新都被拒', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    act.ensure(WED)
    expect(act.mysteryOpen).toBe(false)
    expect(act.mysteryRows).toEqual([])
    expect(act.buyMystery('mystery:ticket', WED).ok).toBe(false)
    expect(act.rerollMystery(WED).ok).toBe(false)
  })
})

// ---------- 活动 store:节日 ----------

describe('活动 store · 节日档期', () => {
  it('档期内:每日赐福与兑换各限一次,重复调用一分不发', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    act.ensure(SPRING)

    expect(act.festivalActive).toBe(true)
    expect(act.festivalName).toBe('春节')
    expect(act.festivalBonus).toBe(1.5)

    const s0 = gnValue(res.spiritStone)
    const w0 = res.wudao
    expect(act.claimFestivalGift(SPRING).ok).toBe(true)
    expect(res.wudao - w0).toBe(12)
    expect(gnValue(res.spiritStone) - s0).toBeCloseTo(gnValue(stoneByTier(1, 30)), 6)
    expect(act.claimFestivalGift(SPRING).ok).toBe(false) // 同日幂等

    const e = act.exchangeFestival(SPRING)
    expect(e.ok).toBe(true)
    expect(e.name).toBe('新春赐福')
    expect(act.exchangeFestival(SPRING).ok).toBe(false) // 同日一次
  })

  it('非档期:赐福与兑换一律拒绝', () => {
    freshStores()
    const act = useActivities()
    act.ensure(PLAIN)
    expect(act.festivalActive).toBe(false)
    expect(act.claimFestivalGift(PLAIN).ok).toBe(false)
    expect(act.exchangeFestival(PLAIN).ok).toBe(false)
  })

  it('跨多日(离线):同一份赐福不重复累积,次日方可再领一次', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    act.ensure(SPRING)
    expect(act.claimFestivalGift(SPRING).ok).toBe(true)
    // 离线三日归来:只有今日这一份,不能补领三日
    act.ensure(SPRING + 3 * DAY_MS)
    expect(act.claimFestivalGift(SPRING + 3 * DAY_MS).ok).toBe(true)
    expect(act.claimFestivalGift(SPRING + 3 * DAY_MS).ok).toBe(false)
  })
})

// ---------- 存档:自愈与持久化 ----------

describe('活动 store · 坏档自愈与持久化', () => {
  it('坏字段一律夹回默认(日 = 0、越界计数夹回上限、售罄键去重过滤)', () => {
    freshStores()
    localStorage.setItem('guixu.activities', JSON.stringify({
      pigDay: -3,
      pigDepositedTodayN: 999,
      pigSavedN: 'x',
      pigEarnBaseline: null,
      pigOpens: -1,
      mysteryDay: 1.9,
      mysteryReroll: 99,
      mysterySold: ['a', 'a', 'b', 3],
      festDay: null,
      festivalGiftDay: -2,
      festivalExchangeDay: 'nope'
    }))
    const act = useActivities()
    expect(act.pigDay).toBe(0)
    expect(act.pigDepositedTodayN).toBe(PIG_DAILY_CAP_N)
    expect(act.pigSavedN).toBe(0)
    expect(act.pigEarnBaseline).toBe(0)
    expect(act.pigOpens).toBe(0)
    expect(act.mysteryDay).toBe(1)
    expect(act.mysteryReroll).toBe(MYSTERY_REROLL_PER_DAY)
    expect(act.mysterySold).toEqual(['a', 'b'])
    expect(act.festDay).toBe(0)
    expect(act.festivalGiftDay).toBe(0)
    expect(act.festivalExchangeDay).toBe(0)
  })

  it('老档完全没有本分片:建店即用,福猪 / 神秘商店都能正常走', () => {
    freshStores()
    const act = useActivities()
    const res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    expect(act.pigSavedN).toBe(0)
    expect(act.pigDay).toBe(0)
    act.ensure(SAT)
    expect(act.mysteryOpen).toBe(true)
    expect(act.buyMystery(act.mysteryRows[0].key, SAT).ok).toBe(true)
  })

  it('重开存档后同日领过的赐福不再发第二份,次日方可再领', async () => {
    freshStores()
    let act = useActivities()
    let res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    act.ensure(SPRING)
    expect(act.claimFestivalGift(SPRING).ok).toBe(true)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.activities')!

    freshStores()
    localStorage.setItem('guixu.activities', raw)
    act = useActivities()
    res = useResources()
    res.spiritStone = stoneByTier(1, 100000)
    act.ensure(SPRING)
    expect(act.festivalGiftCanClaim).toBe(false)
    expect(act.claimFestivalGift(SPRING).ok).toBe(false) // 离线 / 重开不产生第二份
    act.ensure(SPRING + DAY_MS)
    expect(act.claimFestivalGift(SPRING + DAY_MS).ok).toBe(true)
  })
})
