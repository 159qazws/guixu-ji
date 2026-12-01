import { describe, expect, it } from 'vitest'
import type { CombatResult } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { stoneByTier } from './formulas'
import {
  WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_FAME, WORLD_BOSS_HP, WORLD_BOSS_KILL_FAME,
  WORLD_BOSS_KILL_XIAYI, WORLD_BOSS_OFFLINE_HINT, WORLD_BOSS_ONLINE_WINDOW_MS,
  WORLD_BOSS_PARTICIPATION_CARDS, WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES, WORLD_BOSS_RANK_REWARD_N,
  WORLD_BOSS_RANK_REWARDS, WORLD_BOSS_XIAYI, bossTypeById,
} from '@/data/bossTypes'
import { DAOISTS, daoistDef } from '@/data/companions'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import { uiSource } from './reachability'
import {
  challengeReward, countOnline, damagePointsOf, hpPermille, killBonus, participationRewardOf, playerDamageOf,
  rankHits, rankOf, rankRewardOf, sharedHpLeft, sharedMaxHp, totalDamage, worldBossView,
  worldCycleId, type WorldBossHit,
} from './worldBoss'

// 世界 BOSS 多人玩法的**共用纯口径**（§12）：服务端与客户端读同一份。
// 这里只钉「数是怎么算的」—— 固定血条 / 真实伤害 / 次数 / 伤害榜 / 排名奖 / 参与奖。
// 世界层的门禁与发奖在 server/worldboss.test.mjs 里端到端验证。

/** 北京钟点构造（与 runner 时区无关），用于期次键断言 */
function bjAt(h: number, m = 0, dayOffset = 0): number {
  return Date.UTC(2025, 5, 10 + dayOffset, h - 8, m, 0, 0)
}

function hit(userId: string, damage: number, attempts = 1, lastAt = 0, name = userId): WorldBossHit {
  return { userId, name, damage, attempts, lastAt }
}

describe('世界 BOSS · 期次(整日单场)', () => {
  it('期次键 = 北京日号:同日不变,跨 0 点进位', () => {
    expect(worldCycleId(bjAt(0))).toBe(worldCycleId(bjAt(23, 59)))
    expect(worldCycleId(bjAt(23, 59))).not.toBe(worldCycleId(bjAt(23, 59, 1)))
    // 0 点即新的一期(与旧的双时段 12:00/21:00 无关)
    expect(worldCycleId(bjAt(12))).toBe(worldCycleId(bjAt(11, 59)))
  })

  it('在线判定只认窗口内、非未来的活跃时刻(仅作展示,不参与血条)', () => {
    const now = 1_000_000_000
    const active = {
      a: now,
      b: now - (WORLD_BOSS_ONLINE_WINDOW_MS - 1000),
      c: now - (WORLD_BOSS_ONLINE_WINDOW_MS + 1000),
      d: now + 10 * 60 * 1000,
      e: Number.NaN,
    }
    expect(countOnline(active, now)).toBe(2)
    expect(countOnline(null, now)).toBe(0)
  })
})

describe('世界 BOSS · 固定血条(真实伤害口径)', () => {
  it('血量上限恒为固定值,与人数/次数无关', () => {
    expect(sharedMaxHp()).toBe(WORLD_BOSS_HP)
    // 2026-10 曲线复审后重标定:血条随战斗曲线等比收敛(1e11 → 5e9),
    // 守卫从「等值 1000 亿」改为「固定 + 落在可击杀量级」的区间断言。
    expect(WORLD_BOSS_HP).toBe(5_000_000_000)
    expect(WORLD_BOSS_HP).toBeGreaterThan(1_000_000_000)
    expect(WORLD_BOSS_HP).toBeLessThan(20_000_000_000)
    expect(sharedHpLeft(WORLD_BOSS_HP, 120)).toBe(WORLD_BOSS_HP - 120)
    expect(sharedHpLeft(WORLD_BOSS_HP, WORLD_BOSS_HP + 1)).toBe(0)
    expect(sharedHpLeft(WORLD_BOSS_HP, -5)).toBe(WORLD_BOSS_HP)
  })

  it('剩余千分比 0..1000', () => {
    // 以血条的固定比例取伤害,与绝对值无关(血条重标定后不再依赖 1e11 这个数)
    expect(hpPermille(WORLD_BOSS_HP, 0)).toBe(1000)
    expect(hpPermille(WORLD_BOSS_HP, WORLD_BOSS_HP / 4)).toBe(750)
    expect(hpPermille(WORLD_BOSS_HP, WORLD_BOSS_HP)).toBe(0)
  })

  it('每人每日次数为 1(0 点重置)', () => {
    expect(WORLD_BOSS_DAILY_ATTEMPTS).toBe(1)
  })
})

describe('世界 BOSS · 伤害折算与即时奖', () => {
  it('个人斩杀占比点数:打满自身血条 = 100 点,斩杀溢出封顶 120 点', () => {
    expect(damagePointsOf(50, 100)).toBe(50)
    expect(damagePointsOf(100, 100)).toBe(100)
    expect(damagePointsOf(999, 100)).toBe(120)
    expect(damagePointsOf(0, 100)).toBe(0)
    expect(damagePointsOf(100, 0)).toBe(0)
    expect(damagePointsOf(-3, 100)).toBe(0)
  })

  it('战报伤害只数我方出手(side=p)', () => {
    const result = {
      log: [
        { side: 'p', dmg: 30 },
        { side: 'e', dmg: 999 },
        { side: 'p', dmg: 12.7 },
        { side: 'p' },
        { side: 'p', dmg: Number.NaN },
      ],
    } as unknown as CombatResult
    expect(playerDamageOf(result)).toBe(43)
    expect(playerDamageOf({ log: [] } as unknown as CombatResult)).toBe(0)
  })

  it('即时奖按当次占比折算,打满得全额,过低也保底 1', () => {
    const full = challengeReward(100, 1)
    expect(full.fame).toBe(WORLD_BOSS_FAME)
    expect(full.xiayi).toBe(WORLD_BOSS_XIAYI)
    expect(full.stoneN).toBe(3)
    expect(full.stone).toEqual(stoneByTier(1, 3))

    const half = challengeReward(50, 1)
    expect(half.fame).toBe(Math.ceil(WORLD_BOSS_FAME * 0.5))
    expect(half.xiayi).toBe(Math.ceil(WORLD_BOSS_XIAYI * 0.5))

    const zero = challengeReward(0, 1)
    expect(zero.fame).toBe(1)
    expect(zero.xiayi).toBe(1)
    expect(zero.stoneN).toBe(1)
  })

  it('击杀奖是固定的一份,人人相同', () => {
    expect(killBonus()).toEqual({ fame: WORLD_BOSS_KILL_FAME, xiayi: WORLD_BOSS_KILL_XIAYI })
  })
})

describe('世界 BOSS · 伤害榜与快照', () => {
  it('榜按真实伤害降序,同名次并列;零伤/坏行不入榜', () => {
    const hits = [hit('a', 50, 1, 5), hit('b', 120, 1, 3), hit('c', 120, 1, 9), hit('d', 0)]
    const top = rankHits(hits)
    expect(top.map((e) => e.userId)).toEqual(['b', 'c', 'a', 'd'])
    expect(top.map((e) => e.rank)).toEqual([1, 1, 3, 4])
    expect(rankHits(hits, 2)).toHaveLength(2)
    expect(rankOf(hits, 'a')).toBe(3)
    expect(rankOf(hits, 'nobody')).toBe(0)
  })

  it('总伤害 = 各人真实伤害之和(忽略坏值)', () => {
    expect(totalDamage([hit('a', 50), hit('b', 70)])).toBe(120)
    expect(totalDamage([hit('a', -5), hit('b', 3)])).toBe(3)
    expect(totalDamage(null)).toBe(0)
  })

  it('快照:血条总量恒为固定值,不随在线人数伸缩', () => {
    const hits = [hit('u1', 50, 1, 2, '甲'), hit('u2', 120, 1, 1, '乙')]
    const solo = worldBossView({ cycleId: 1, hits, onlineCount: 1, userId: 'u1' })
    expect(solo.maxHp).toBe(WORLD_BOSS_HP)
    expect(solo.hp).toBe(WORLD_BOSS_HP - 170)
    expect(solo.participants).toBe(2)
    expect(solo.attemptsPerBoss).toBe(WORLD_BOSS_DAILY_ATTEMPTS)
    expect(solo.me).toEqual({ damage: 50, attempts: 1, attemptsLeft: 0, rank: 2 })

    // 同一份累计伤害,在线人数拉到 10 → 血条总量不变
    const crowd = worldBossView({ cycleId: 1, hits, onlineCount: 10, userId: 'u1' })
    expect(crowd.maxHp).toBe(WORLD_BOSS_HP)
    expect(crowd.hp).toBe(WORLD_BOSS_HP - 170)
  })

  it('快照:未参战者 me 归零且余 1 次;击败态照实回吐', () => {
    const view = worldBossView({
      cycleId: 7, hits: [hit('u2', WORLD_BOSS_HP, 1, 9, '乙')], onlineCount: 1, userId: 'me',
      defeatedAt: 123, killerName: '乙',
    })
    expect(view.defeated).toBe(true)
    expect(view.killerName).toBe('乙')
    expect(view.hp).toBe(0)
    expect(view.hpPermille).toBe(0)
    expect(view.me).toEqual({ damage: 0, attempts: 0, attemptsLeft: WORLD_BOSS_DAILY_ATTEMPTS, rank: 0 })
    expect(view.top[0].userId).toBe('u2')
  })
})

describe('世界 BOSS · 排名奖与参与奖', () => {
  /** 确定化随机:pick 取首项,int 固定,n 固定 —— 单点钉死「掷点怎么用」 */
  function stubRng(n = 1): RandomService {
    return {
      next: () => 0.5,
      chance: () => true,
      float: (lo) => lo,
      int: (_lo, _hi) => n,
      pick: (arr) => arr[0],
      weighted: (arr) => arr[0],
    }
  }

  it('排名奖:前 3 名各发一份,含道器/神品装备 + 混元天晶 + 名声', () => {
    expect(WORLD_BOSS_RANK_REWARD_N).toBe(3)
    const first = rankRewardOf(1)
    expect(first).toEqual([
      { type: 'equip', id: '5', n: 1 },
      { type: 'material', id: HUNYUAN_CRYSTAL_ID, n: 5 },
      { type: 'currency', id: 'mingsheng', n: 300 },
    ])
    // 前 3 名都能拿到;第 4 名回空 —— 不凭空发奖
    for (const r of WORLD_BOSS_RANK_REWARDS) expect(rankRewardOf(r.rank).length).toBe(3)
    expect(rankRewardOf(WORLD_BOSS_RANK_REWARD_N + 1)).toEqual([])
  })

  it('参与奖:中/下人物卡随机 + 品质较差(下/中品)的道侣灵魂', () => {
    const part = participationRewardOf(stubRng(3))
    expect(WORLD_BOSS_PARTICIPATION_CARDS).toContain(part.cards.quality)
    expect(part.cards.n).toBe(3)
    expect(part.cards.n).toBeGreaterThanOrEqual(1)
    const soul = daoistDef(part.soul)
    expect(soul).toBeDefined()
    expect(WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES).toContain(soul!.quality)

    // 随机多次:卡档恒在中/下,灵魂恒是下/中品道侣
    const rng = createRandom(2026)
    const lowPool = new Set(DAOISTS.filter((d) => WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES.includes(d.quality)).map((d) => d.id))
    for (let i = 0; i < 50; i++) {
      const r = participationRewardOf(rng)
      expect(WORLD_BOSS_PARTICIPATION_CARDS).toContain(r.cards.quality)
      expect(r.cards.n).toBeGreaterThanOrEqual(1)
      expect(lowPool.has(r.soul)).toBe(true)
    }
  })
})

describe('世界 BOSS · 可达性(入口与产出都得在)', () => {
  it('BOSS 表里的世界 BOSS 有入口、次数说明为「每自然日 1 次 / 0 点重置 / 固定血条」', () => {
    const def = bossTypeById('world')!
    expect(def.entry.length).toBeGreaterThan(0)
    expect(def.limit).toContain('0 点重置')
    expect(def.limit).toContain('50 亿')
    expect(def.limit).toContain('排名')
    // 产出名目里得有这几样 —— 拿得到也要看得见名头
    const drops = def.drops.join('')
    expect(drops).toContain('人物卡')
    expect(drops).toContain('灵魂')
    expect(drops).toContain('排名奖')
  })

  it('界面接得住:挑战入口、剩余次数、当前排名、奖励说明与离线提示都在 view 源码里', () => {
    const ui = uiSource()
    for (const anchor of [
      'challengeWorldBoss', 'data-world-rank', 'data-world-attempts', 'data-world-mine',
      'data-world-rewards', 'data-world-rewards-mail', 'WORLD_BOSS_OFFLINE_HINT',
    ]) {
      expect(ui, `界面源码里找不到世界 BOSS 锚点 ${anchor}`).toContain(anchor)
    }
    expect(WORLD_BOSS_OFFLINE_HINT.length).toBeGreaterThan(0)
  })
})
