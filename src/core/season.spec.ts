import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useSeason } from '@/stores/season'
import { useGame } from '@/stores/game'
import { useMail } from '@/stores/mail'
import { weekNumberOf } from '@/core/daily'
import { SEASONS } from '@/data/season'
import { SEASON_WEEKLY_TASKS } from '@/data/seasonTasks'
import {
  seasonEnabled, activeSeason, seasonTierOf, tierReward, claimableTiers, readSeasonView
} from '@/core/season'

// 赛季规则唯一出口:阶位换算、可领判定、视图拼装 —— 客户端界面与服务端裁定共用这一份。

const S1 = SEASONS[0]
const DAY = 86_400_000
const IN_S1 = S1.startAt + DAY

describe('赛季:开关与取用', () => {
  it('开关默认开(功能开关 def=true,已点亮)', () => {
    expect(seasonEnabled()).toBe(true)
  })

  it('activeSeason 在时段内命中、时段外回 null', () => {
    expect(activeSeason(IN_S1)?.id).toBe(S1.id)
    expect(activeSeason(S1.startAt - DAY)).toBeNull()
  })
})

describe('赛季:阶位换算', () => {
  it('经验 → 档位(含边界与封顶)', () => {
    expect(seasonTierOf(0, S1)).toBe(0)
    expect(seasonTierOf(S1.expPerTier, S1)).toBe(1)
    expect(seasonTierOf(S1.expPerTier * 3, S1)).toBe(3)
    // 超出上限封顶
    expect(seasonTierOf(S1.expPerTier * (S1.maxTier + 50), S1)).toBe(S1.maxTier)
  })

  it('负经验夹到 0', () => {
    expect(seasonTierOf(-999, S1)).toBe(0)
  })
})

describe('赛季:奖励与可领', () => {
  it('tierReward 命中与未命中', () => {
    expect(tierReward(S1, 1)?.tier).toBe(1)
    expect(tierReward(S1, 0)).toBeNull()
  })

  it('claimableTiers 只列已达且未领的档', () => {
    const exp = S1.expPerTier * 2
    expect(claimableTiers(exp, S1, [])).toEqual([1, 2])
    expect(claimableTiers(exp, S1, [1])).toEqual([2])
    expect(claimableTiers(exp, S1, [1, 2])).toEqual([])
  })
})

describe('赛季:视图拼装(读 store,不自算)', () => {
  beforeEach(() => freshStores())

  it('按当前赛季 id 对齐,拼出进度条所需字段', () => {
    const season = useSeason()
    season.seasonId = S1.id
    season.exp = S1.expPerTier * 2 + 5
    const v = readSeasonView(IN_S1)!
    expect(v.seasonId).toBe(S1.id)
    expect(v.tier).toBe(2)
    expect(v.expInto).toBe(5)
    expect(v.maxTier).toBe(S1.maxTier)
    expect(v.rows).toHaveLength(S1.maxTier)
    // 已达档的免费轨可领
    expect(v.rows.find((r) => r.tier === 2)?.freeClaimable).toBe(true)
    // 未达档不可领
    expect(v.rows.find((r) => r.tier === 3)?.reached).toBe(false)
  })

  it('store 记的是别的赛季时,进度按 0 计(跨季作废)', () => {
    const season = useSeason()
    season.seasonId = 's3'
    season.exp = S1.expPerTier * 10
    const v = readSeasonView(IN_S1)!
    expect(v.exp).toBe(0)
    expect(v.tier).toBe(0)
    expect(v.rows.every((r) => !r.freeClaimable)).toBe(true)
  })

  it('非赛季时段回 null', () => {
    expect(readSeasonView(S1.startAt - DAY)).toBeNull()
  })
})

describe('赛季:周课宝箱', () => {
  beforeEach(() => freshStores())

  /** 先把基线拨到全 0(开周那一刻),再把计数推到各任务目标 */
  function finishWeekly(now: number) {
    const season = useSeason()
    const game = useGame()
    season.seasonId = S1.id
    season.ensureTasks(now)
    for (const t of SEASON_WEEKLY_TASKS) game.counters[t.counter] = t.target
  }

  it('周课未竟不得开箱', () => {
    const season = useSeason()
    const mail = useMail()
    season.seasonId = S1.id
    season.ensureTasks(IN_S1)
    const r = season.claimWeeklyChest(IN_S1)
    expect(r.ok).toBe(false)
    expect(season.weeklyChestWeek).toBe(0)
    expect(mail.localMails).toHaveLength(0)
  })

  it('全部周课达成可开箱一次,奖励经邮件投递', () => {
    const season = useSeason()
    const mail = useMail()
    finishWeekly(IN_S1)
    const r = season.claimWeeklyChest(IN_S1)
    expect(r.ok).toBe(true)
    expect(season.weeklyChestWeek).toBe(weekNumberOf(IN_S1))
    expect(mail.localMails).toHaveLength(1)
    expect(mail.localMails[0].attachments?.length).toBeGreaterThan(0)
    // 同一周第二次拒绝(不重复投递)
    expect(season.claimWeeklyChest(IN_S1 + 1).ok).toBe(false)
    expect(mail.localMails).toHaveLength(1)
  })

  it('跨周重开:旧周已领不挡新周,但新周仍需重新达成', () => {
    const season = useSeason()
    const game = useGame()
    finishWeekly(IN_S1)
    expect(season.claimWeeklyChest(IN_S1).ok).toBe(true)

    const NEXT_WEEK = IN_S1 + 7 * DAY
    // 新周基线拨到当下 → 计数虽高,本周进度从 0 起算
    expect(season.claimWeeklyChest(NEXT_WEEK).ok).toBe(false)
    // 再推一轮计数,新周即可开箱
    for (const t of SEASON_WEEKLY_TASKS) game.counters[t.counter] += t.target
    expect(season.claimWeeklyChest(NEXT_WEEK).ok).toBe(true)
  })

  it('坏值自愈:周号归一为非负整数', () => {
    const season = useSeason()
    season.weeklyChestWeek = -3
    season.sanitize()
    expect(season.weeklyChestWeek).toBe(0)
  })
})
