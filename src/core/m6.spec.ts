import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { gn, gnValue } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { profileFromLegacy } from './linggenGen'
import type { CombatantSnap } from '@/types'

// ---------- A. 五塔(§11) ----------
import {
  TOWERS, TOWER_DIFFICULTY_NOTES, towerDefById, towerRewardOf,
  HEAVEN_TOWER_MAX_FLOOR, SPIRIT_TOWER_MAX_FLOOR, GEM_TOWER_MAX_FLOOR,
  SUTRA_TOWER_MAX_FLOOR, TRIAL_TOWER_MAX_BATTLES, TRIAL_TOWER_REWARD_MULT,
  TRIAL_TOWER_TICKET_WENCAI, TOWER_FLOOR_STONE_N, SPIRIT_TOWER_STONE_N,
  HEAVEN_TOWER_GEM_EVERY
} from '@/data/towers'
import { GEM_TOWER_REWARD_INTERVAL } from '@/data/gems'
import { towerFoeAt, beginTowerRunOf, fightTowerFloorOf, canChallengeTower, trialTicketCost } from './towers'
import { useTowers } from '@/stores/towers'

// ---------- B. BOSS(§12) ----------
import {
  BOSS_TYPES, bossTypeById, WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_HP,
  WILD_BOSS_DAYS, WILD_BOSS_DAILY_LIMIT,
  SECT_FORBIDDEN_LOCK_DAYS, TIANJI_MIN_MAJOR, TIANJI_HEAL_BETWEEN,
  TIANJI_NO_YUAN_RECOVER, TIANJI_DAILY_EXCHANGE_LIMIT, TIANJI_EXCHANGE_FAME_COST
} from '@/data/bossTypes'
import {
  wildBossRefreshesOn, sectForbiddenLocked, forbiddenBossPower, tianjiRules, tianjiGauntlet
} from './bossTypes'
import { worldCycleId } from './worldBoss'
import { useBosses } from '@/stores/bosses'

// ---------- C. 十八日常(§15) ----------
import {
  DAILY_QUESTS, DAILY_QUEST_COUNT, dailyQuestById, memorialExpReward,
  memorialGivesExp, sectQuestRefreshesOn, MEMORIAL_EXP_MAX_LEVEL,
  MEMORIAL_NO_EXP_MIN_LEVEL, MEMORIAL_EXP_RATIO
} from '@/data/questDaily'
import { useDaily } from '@/stores/daily'

// ---------- D. 货币 + 坊市五子功能(§13) ----------
import { CURRENCIES } from '@/data/tables/currencies'
import {
  TRIGRAMS, trigramById, manualPageRank, TRIGRAM_MANUAL_PAGES,
  TREASURE_DAILY_LIMIT, TREASURE_WENCAI_TICKET_COST, TREASURE_OFFERS, INN_FREE_AID_PER_DAY,
  INN_FREE_SHARD_PER_DAY, INN_AID_XIAYI, PAWN_YUELI_UNIT, pawnStone,
  APPRAISAL_RANK_MIN, APPRAISAL_RANK_MAX, XIAYI_TITLE_COST, XIAYI_TITLE_ID,
  INN_AID_CARDS, INN_DAILY_CARD_CAP, INN_SHARD_CARDS, MARKET_CARD_QTY
} from './market'
import { useMarket } from '@/stores/market'
import { useCompanions } from '@/stores/companions'
import { titleDef } from '@/data/titles'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'

/** 远离 1970 的普通北京日,避免与「0 = 从未」混淆 */
const DAY = 20000
const DAY_MS = 86_400_000
const T0 = DAY * DAY_MS
/** 北京钟点构造(与 runner 时区无关):世界 BOSS 期次按北京时间日号口径 */
function bjAt(h: number, m = 0, dayOffset = 0): number {
  return Date.UTC(2025, 5, 10 + dayOffset, h - 8, m, 0, 0)
}
/** 构造一份保底战斗快照(仅用于天机「关间不回血蓝」断言) */
function snap(name: string, power: number): CombatantSnap {
  return { name, attack: gn(power), defense: gn(power), maxHp: gn(power), speed: 10, mods: {}, skills: [] }
}

// ============================================================
// A. 五塔
// ============================================================

describe('五塔 · 数据表与上限(§11)', () => {
  it('五塔齐备,层数上限 1:1 对齐规格书', () => {
    expect(TOWERS.map((t) => t.id)).toEqual(['heaven', 'spirit', 'gem', 'sutra', 'sword'])
    expect(HEAVEN_TOWER_MAX_FLOOR).toBe(249)
    expect(SPIRIT_TOWER_MAX_FLOOR).toBe(99)
    expect(GEM_TOWER_MAX_FLOOR).toBe(150)
    expect(SUTRA_TOWER_MAX_FLOOR).toBe(40)
    expect(TRIAL_TOWER_MAX_BATTLES).toBe(500)
    expect(towerDefById('heaven')!.maxFloor).toBe(249)
    expect(towerDefById('spirit')!.maxFloor).toBe(99)
    expect(towerDefById('gem')!.maxFloor).toBe(150)
    expect(towerDefById('sutra')!.maxFloor).toBe(40)
    expect(towerDefById('sword')!.maxFloor).toBe(500)
  })

  it('各塔奖励类型与重置规则各自落位', () => {
    expect(towerDefById('heaven')!.rewardKind).toBe('all')
    expect(towerDefById('spirit')!.rewardKind).toBe('stone')
    expect(towerDefById('gem')!.rewardKind).toBe('gem')
    expect(towerDefById('sutra')!.rewardKind).toBe('read')
    expect(towerDefById('sword')!.rewardKind).toBe('sword')
    // 天下第一楼每层每日首次重置免费(通关层数=永久进度)
    expect(towerDefById('heaven')!.resetRule).toBe('daily-free')
    // 试剑涯按场次,且无掉落
    expect(towerDefById('sword')!.resetRule).toBe('battles')
    expect(towerDefById('sword')!.noDrops).toBe(true)
  })

  it('天下第一楼奖励四类俱发,每 10 层额外 1 颗 1 级宝石', () => {
    const heaven = towerDefById('heaven')!
    const r1 = towerRewardOf(heaven, 1)
    expect(r1.stoneN).toBe(TOWER_FLOOR_STONE_N)
    expect(r1.expSecs).toBeGreaterThan(0)
    expect(r1.coin).toBeGreaterThan(0)
    expect(r1.gemLevel).toBe(0)
    expect(towerRewardOf(heaven, HEAVEN_TOWER_GEM_EVERY).gemLevel).toBe(1)
    expect(towerRewardOf(heaven, 11).gemLevel).toBe(0)
  })

  it('宝石楼:每 3 层通关发 1 颗 2 级宝石,其余层发 1 级垫底(复用 M3 口径)', () => {
    const gem = towerDefById('gem')!
    expect(GEM_TOWER_REWARD_INTERVAL).toBe(3)
    for (let f = 1; f <= 12; f++) {
      const r = towerRewardOf(gem, f)
      expect(r.gemLevel, `第 ${f} 层宝石等级不符`).toBe(f % GEM_TOWER_REWARD_INTERVAL === 0 ? 2 : 1)
      expect(r.gemCount).toBe(1)
    }
  })

  it('灵石楼纯灵石;藏经阁纯阅历', () => {
    const spirit = towerRewardOf(towerDefById('spirit'), 1)
    expect(spirit.stoneN).toBe(SPIRIT_TOWER_STONE_N)
    expect(spirit.expSecs).toBe(0)
    expect(spirit.gemCount).toBe(0)
    const sutra = towerRewardOf(towerDefById('sutra'), 1)
    expect(sutra.read).toBeGreaterThan(0)
    expect(sutra.stoneN).toBe(0)
  })

  it('试剑涯:收益 ×6、门票 500 文采值、无掉落(上限同步 ×6)', () => {
    expect(TRIAL_TOWER_REWARD_MULT).toBe(6)
    expect(TRIAL_TOWER_TICKET_WENCAI).toBe(500)
    const r = towerRewardOf(towerDefById('sword'), 1)
    expect(r.stoneN).toBe(TOWER_FLOOR_STONE_N * TRIAL_TOWER_REWARD_MULT)
    expect(r.expSecs).toBeGreaterThan(0)
    expect(r.gemLevel).toBe(0)
    expect(r.gemCount).toBe(0)
  })

  it('非法塔 / 非法层给空奖励,不凭空发账', () => {
    const empty = towerRewardOf(undefined, 1)
    expect(empty.stoneN).toBe(0)
    expect(empty.expSecs).toBe(0)
    expect(empty.gemCount).toBe(0)
    expect(towerRewardOf(towerDefById('heaven'), 0).stoneN).toBe(0)
    expect(towerRewardOf(towerDefById('heaven'), -5).stoneN).toBe(0)
  })

  it('攻略要点(162 层分水岭)写进数据供面板展示', () => {
    expect(TOWER_DIFFICULTY_NOTES.before162).toContain('穿透')
    expect(TOWER_DIFFICULTY_NOTES.after162).toContain('吸血')
  })

  it('五塔与既有镇虚塔共用造敌管线(层高敌强)', () => {
    freshStores()
    const a = towerFoeAt(1)
    const b = towerFoeAt(11)
    expect(gnValue(b.maxHp)).toBeGreaterThan(gnValue(a.maxHp))
  })
})

describe('五塔 · store 进度 / 门票 / 自愈', () => {
  it('daily-free 塔跨日免费重置今日进度,但永久进度不丢', () => {
    freshStores()
    const t = useTowers()
    t.markClear('heaven', 5, T0)
    expect(t.stateOf('heaven').topFloor).toBe(5)
    expect(t.stateOf('heaven').dailyTop).toBe(5)
    t.ensureDaily(T0 + DAY_MS)
    expect(t.stateOf('heaven').dailyTop).toBe(0) // 免费重置
    expect(t.stateOf('heaven').topFloor).toBe(5) // 永久进度仍在
  })

  it('非 daily-free 塔不受跨日影响', () => {
    freshStores()
    const t = useTowers()
    t.markClear('spirit', 7, T0)
    t.ensureDaily(T0 + DAY_MS)
    expect(t.stateOf('spirit').dailyTop).toBe(7)
    expect(t.stateOf('spirit').topFloor).toBe(7)
  })

  it('试剑涯场次上限 500 触顶', () => {
    freshStores()
    const t = useTowers()
    for (let i = 0; i < 520; i++) t.noteBattle('sword')
    expect(t.stateOf('sword').battles).toBe(TRIAL_TOWER_MAX_BATTLES)
  })

  it('门票收支原子:不足不出账', () => {
    freshStores()
    const t = useTowers()
    t.addTicket(2)
    expect(t.trialTickets).toBe(2)
    expect(t.spendTicket(1)).toBe(true)
    expect(t.trialTickets).toBe(1)
    expect(t.spendTicket(5)).toBe(false)
    expect(t.trialTickets).toBe(1)
  })

  // —— 门票价与场次上限:文案跟着常量走,不许各写一份 ——
  it('拒入文案随常量变:无票说票价、触顶说上限', () => {
    freshStores()
    const denied = canChallengeTower('sword')
    expect(denied.ok).toBe(false)
    expect(denied.reason).toContain(`${trialTicketCost()}`)
    expect(denied.reason).toContain('文采值')
    const t = useTowers()
    for (let i = 0; i < TRIAL_TOWER_MAX_BATTLES; i++) t.noteBattle('sword')
    const capped = canChallengeTower('sword')
    expect(capped.ok).toBe(false)
    expect(capped.reason).toContain(`${TRIAL_TOWER_MAX_BATTLES}`)
    expect(capped.reason).toContain('触顶')
  })

  it('塔说明 / 聚宝阁货架 / 货币表:门票与场次数字都出自同一常量', () => {
    const sword = towerDefById('sword')!
    expect(sword.desc).toContain(`${TRIAL_TOWER_TICKET_WENCAI} 文采值`)
    expect(sword.desc).toContain(`${TRIAL_TOWER_MAX_BATTLES} 场`)
    const offer = TREASURE_OFFERS.find((o) => o.id === 'trial_ticket')!
    expect(offer.cost).toBe(TRIAL_TOWER_TICKET_WENCAI)
    expect(offer.desc).toContain(`${TRIAL_TOWER_TICKET_WENCAI} 文采值`)
    const wencai = CURRENCIES.find((c) => c.id === 'wencaizhi')!
    expect(wencai.cost).toContain(`${TRIAL_TOWER_TICKET_WENCAI}`)
  })

  it('canChallengeTower 内不再出现硬编码 500', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/core/towers.ts'), 'utf8')
    const from = src.indexOf('export function canChallengeTower')
    const gate = src.slice(from, src.indexOf('export function beginTowerRunOf'))
    expect(gate).toContain('TRIAL_TOWER_MAX_BATTLES')
    expect(gate).toContain('trialTicketCost()')
    expect(gate).not.toContain('500')
  })

  it('登塔战斗复用同一造敌/结算管线(五塔非第二套战斗)', () => {
    freshStores()
    const p = usePlayer()
    p.initCharacter('试塔者', profileFromLegacy('fire'))
    p.major = 8
    useGame().startNow(Date.now())
    const t = useTowers()
    expect(beginTowerRunOf('spirit', T0).ok).toBe(true)
    expect(t.session?.towerId).toBe('spirit')
    const fb = fightTowerFloorOf('spirit', createRandom(1))
    expect(fb).not.toBeNull()
    expect(fb!.towerId).toBe('spirit')
    expect(fb!.floor).toBe(1)
  })

  it('试剑涯无门票拒入;有门票则消耗一张进场', () => {
    freshStores()
    const p = usePlayer()
    p.initCharacter('试剑者', profileFromLegacy('fire'))
    p.major = 6
    useGame().startNow(Date.now())
    const t = useTowers()
    const denied = beginTowerRunOf('sword', T0)
    expect(denied.ok).toBe(false)
    expect(denied.reason).toContain('门票')
    t.addTicket(1)
    expect(beginTowerRunOf('sword', T0).ok).toBe(true)
    expect(t.trialTickets).toBe(0)
  })

  it('sanitize:进度逐字段夹回、未知塔丢弃、门票非负', () => {
    freshStores()
    const t = useTowers()
    ;(t as unknown as { progress: unknown }).progress = {
      heaven: { topFloor: '坏', dailyTop: -3, day: Number.NaN, battles: 9e9 },
      ghost: { topFloor: 1, dailyTop: 1, day: 1, battles: 1 }
    }
    ;(t as unknown as { trialTickets: number }).trialTickets = -5
    t.sanitize()
    expect((t.progress as Record<string, unknown>).ghost).toBeUndefined()
    expect(t.progress.heaven.topFloor).toBe(0)
    expect(t.progress.heaven.dailyTop).toBe(0)
    expect(t.trialTickets).toBe(0)
  })

  it('读档即洗:越界进度被夹回上限', () => {
    freshStores()
    localStorage.setItem('guixu.towers', JSON.stringify({
      progress: {
        heaven: { topFloor: 99999, dailyTop: 99999, day: 1, battles: 0 },
        spirit: { topFloor: 0, dailyTop: 0, day: 0, battles: 9999 }
      },
      trialTickets: -2
    }))
    const t = useTowers()
    expect(t.progress.heaven.topFloor).toBe(HEAVEN_TOWER_MAX_FLOOR)
    expect(t.progress.heaven.dailyTop).toBe(HEAVEN_TOWER_MAX_FLOOR)
    expect(t.progress.spirit.battles).toBe(TRIAL_TOWER_MAX_BATTLES)
    expect(t.trialTickets).toBe(0)
  })
})

// ============================================================
// B. BOSS(§12)
// ============================================================

describe('BOSS · 世界 BOSS 整日单场(每自然日 1 次 · 0 点重置)', () => {
  it('次数为 1,血条为固定值(不随人数伸缩,且落在可击杀量级)', () => {
    expect(WORLD_BOSS_DAILY_ATTEMPTS).toBe(1)
    // 2026-10 曲线复审后重标定:不再是写死的 1000 亿,而是「固定 + 与玩家伤害量级匹配」的区间。
    expect(WORLD_BOSS_HP).toBe(5_000_000_000)
    expect(WORLD_BOSS_HP).toBeGreaterThan(1_000_000_000)
    expect(WORLD_BOSS_HP).toBeLessThan(20_000_000_000)
  })

  it('期次 = 北京日号:同日不变,跨 0 点进位', () => {
    expect(worldCycleId(bjAt(0))).toBe(worldCycleId(bjAt(23, 59)))
    expect(worldCycleId(bjAt(23, 59))).not.toBe(worldCycleId(bjAt(23, 59, 1)))
  })
})

describe('BOSS · 野外 / 天机 / 禁法 / 门派禁地', () => {
  it('野外 BOSS:周一 / 周五刷新,当日 40 次上限', () => {
    const mon = bjAt(10, 0, -1)  // 2025-06-09 北京周一
    const fri = bjAt(10, 0, 3)   // 2025-06-13 北京周五
    const tue = bjAt(10, 0, 0)   // 2025-06-10 北京周二
    expect(WILD_BOSS_DAYS).toEqual([1, 5])
    expect(WILD_BOSS_DAILY_LIMIT).toBe(40)
    expect(wildBossRefreshesOn(mon)).toBe(true)
    expect(wildBossRefreshesOn(fri)).toBe(true)
    expect(wildBossRefreshesOn(tue)).toBe(false)

    freshStores()
    const b = useBosses()
    expect(b.settleWildBoss(tue).ok).toBe(false)
    for (let i = 0; i < WILD_BOSS_DAILY_LIMIT; i++) {
      expect(b.settleWildBoss(mon).ok, `第 ${i + 1} 场应可打`).toBe(true)
    }
    expect(b.wildBossToday).toBe(WILD_BOSS_DAILY_LIMIT)
    expect(b.settleWildBoss(mon).ok).toBe(false)
  })

  it('天机:每关不回血、不回蓝', () => {
    expect(TIANJI_HEAL_BETWEEN).toBe(0)
    expect(TIANJI_NO_YUAN_RECOVER).toBe(true)
    expect(tianjiRules()).toEqual({ healBetweenPct: 0, noYuanRecover: true })
    const rep = tianjiGauntlet(snap('我', 1e6), [snap('敌', 1)], createRandom(1))
    expect(rep.recoverBetween).toBe(false)
    expect(rep.yuanRecoverBetween).toBe(false)
  })

  it('天机金丹期解锁,且每日兑换 1 次', () => {
    freshStores()
    const b = useBosses()
    const p = usePlayer()
    const res = useResources()
    const now = bjAt(12)
    expect(TIANJI_MIN_MAJOR).toBe(2)
    p.major = 1
    expect(b.tianjiUnlocked()).toBe(false)
    expect(b.settleTianji(now).ok).toBe(false)
    p.major = 2
    expect(b.tianjiUnlocked()).toBe(true)
    expect(b.settleTianji(now).ok).toBe(true)
    expect(useGame().counters.tianjiClears).toBe(1)

    res.addFame(gn(TIANJI_EXCHANGE_FAME_COST))
    expect(b.exchangeTianji(now).ok).toBe(true)
    expect(TIANJI_DAILY_EXCHANGE_LIMIT).toBe(1)
    expect(b.exchangeTianji(now).ok).toBe(false)
  })

  it('禁法 BOSS:难度随击杀次数线性递增', () => {
    expect(forbiddenBossPower(0)).toBe(1)
    expect(forbiddenBossPower(10)).toBeCloseTo(2)
    freshStores()
    const b = useBosses()
    b.defeatForbidden()
    b.defeatForbidden()
    expect(b.forbiddenPower()).toBeCloseTo(1.2)
    expect(useGame().counters.forbiddenBossKills).toBe(2)
  })

  it('门派禁地:叛门后 3 天不可打', () => {
    expect(SECT_FORBIDDEN_LOCK_DAYS).toBe(3)
    expect(sectForbiddenLocked(DAY, DAY * DAY_MS)).toBe(true)
    expect(sectForbiddenLocked(DAY, (DAY + 2) * DAY_MS)).toBe(true)
    expect(sectForbiddenLocked(DAY, (DAY + 3) * DAY_MS)).toBe(false)
    expect(sectForbiddenLocked(0, Date.now())).toBe(false)
  })

  it('六类 BOSS 表齐备,各有入口与限次', () => {
    expect(BOSS_TYPES.map((b) => b.id)).toEqual(
      ['personal', 'world', 'wild', 'sect_forbidden', 'tianji', 'forbidden']
    )
    for (const b of BOSS_TYPES) {
      expect(b.entry.length).toBeGreaterThan(0)
      expect(b.limit.length).toBeGreaterThan(0)
      expect(b.drops.length).toBeGreaterThan(0)
    }
    expect(bossTypeById('world')!.limit).toContain('0 点重置')
    expect(bossTypeById('world')!.limit).toContain('50 亿')
    expect(bossTypeById('wild')!.limit).toContain('40')
  })

  it('sanitize:日次数与累计夹回合法区间', () => {
    freshStores()
    localStorage.setItem('guixu.bosses', JSON.stringify({
      wildBossToday: 999, tianjiExchanges: 99, forbiddenKills: '坏'
    }))
    const b = useBosses()
    expect(b.wildBossToday).toBe(WILD_BOSS_DAILY_LIMIT)
    expect(b.tianjiExchanges).toBe(TIANJI_DAILY_EXCHANGE_LIMIT)
    expect(b.forbiddenKills).toBe(0)
  })
})

// ============================================================
// C. 十八日常(§15)
// ============================================================

describe('十八日常 · 数据表(§15)', () => {
  it('日常表整 18 项,字段齐全、id 唯一', () => {
    expect(DAILY_QUEST_COUNT).toBe(18)
    expect(DAILY_QUESTS).toHaveLength(18)
    expect(new Set(DAILY_QUESTS.map((q) => q.id)).size).toBe(18)
    for (const q of DAILY_QUESTS) {
      expect(q.name.length, `${q.id} 缺名`).toBeGreaterThan(0)
      expect(q.entry.length, `${q.id} 缺入口`).toBeGreaterThan(0)
      expect(q.requirement.length, `${q.id} 缺条件`).toBeGreaterThan(0)
      expect(q.reward.length, `${q.id} 缺奖励`).toBeGreaterThan(0)
      expect(q.counter.length, `${q.id} 缺计数名`).toBeGreaterThan(0)
      expect(q.target, `${q.id} 目标非正`).toBeGreaterThan(0)
    }
    expect(DAILY_QUESTS.find((q) => q.counter === 'battleWins')!.target).toBe(3000)
  })

  it('膜拜:≤134 级给当前升级所需经验的 20%,≥135 级不再给经验', () => {
    expect(MEMORIAL_EXP_MAX_LEVEL).toBe(134)
    expect(MEMORIAL_NO_EXP_MIN_LEVEL).toBe(135)
    expect(MEMORIAL_EXP_RATIO).toBe(0.2)
    expect(gnValue(memorialExpReward(1, gn(100)))).toBeCloseTo(20)
    expect(gnValue(memorialExpReward(134, gn(100)))).toBeCloseTo(20)
    expect(gnValue(memorialExpReward(135, gn(100)))).toBe(0)
    expect(memorialGivesExp(134)).toBe(true)
    expect(memorialGivesExp(135)).toBe(false)
  })

  it('门派任务周二 / 周六刷新', () => {
    expect(sectQuestRefreshesOn(2)).toBe(true)
    expect(sectQuestRefreshesOn(6)).toBe(true)
    expect(sectQuestRefreshesOn(3)).toBe(false)
    expect(sectQuestRefreshesOn(0)).toBe(false)
  })
})

describe('十八日常 · store 进度与领取', () => {
  it('进度从「开日基线」起算,未达标不可领,领过不重发', () => {
    freshStores()
    const daily = useDaily()
    const game = useGame()
    const res = useResources()
    daily.ensure(T0)
    expect(daily.questDay).toBe(DAY)
    const def = dailyQuestById('q_kill3000')!
    expect(daily.claimQuest('q_kill3000', T0).ok).toBe(false)
    game.track('battleWins', 3000)
    expect(daily.questProgressOf(def)).toBe(3000)
    const before = gnValue(res.spiritStone)
    const c = daily.claimQuest('q_kill3000', T0)
    expect(c.ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeGreaterThan(before)
    expect(gnValue(res.currencyOf('yueli'))).toBeGreaterThan(0)
    expect(daily.claimQuest('q_kill3000', T0).ok).toBe(false)
    expect(daily.claimQuest('不存在', T0).ok).toBe(false)
  })

  it('跨日:已领清空、基线拨到当下(本日进度从 0 起算)', () => {
    freshStores()
    const daily = useDaily()
    const game = useGame()
    daily.ensure(T0)
    game.track('battleWins', 3000)
    daily.claimQuest('q_kill3000', T0)
    expect(daily.questClaimed).toContain('q_kill3000')
    daily.ensure(T0 + DAY_MS)
    expect(daily.questClaimed).toEqual([])
    expect(daily.questProgressOf(dailyQuestById('q_kill3000')!)).toBe(0)
  })

  it('膜拜每日一次,低境界给经验并入账', () => {
    freshStores()
    const p = usePlayer()
    p.initCharacter('膜拜者', profileFromLegacy('wood'))
    const daily = useDaily()
    daily.ensure(T0)
    const r = daily.memorialize(T0)
    expect(r.ok).toBe(true)
    expect(r.givesExp).toBe(true)
    expect(gnValue(r.exp)).toBeGreaterThan(0)
    expect(useGame().counters.memorials).toBe(1)
    expect(daily.memorialize(T0).ok).toBe(false)
    expect(daily.memorialize(T0 + DAY_MS).ok).toBe(true)
  })

  it('sanitize:日常坏字段自愈,已领只认表内 id', () => {
    freshStores()
    localStorage.setItem('guixu.daily', JSON.stringify({
      questDay: '坏',
      questClaimed: ['q_daily', 'nope', 'q_daily', 3],
      questBaseline: { battleWins: '坏', explores: 4 },
      memorialDay: -1
    }))
    const daily = useDaily()
    expect(daily.questDay).toBe(0)
    expect(daily.questClaimed).toEqual(['q_daily'])
    expect(daily.questBaseline.battleWins).toBe(0)
    expect(daily.questBaseline.explores).toBe(4)
    expect(daily.memorialDay).toBe(0)
  })
})

// ============================================================
// D. 十一货币 + 坊市五子功能(§13)
// ============================================================

describe('十一货币(§13.1)', () => {
  it('货币表 11 种齐备且 id 对齐规格书', () => {
    expect(CURRENCIES).toHaveLength(11)
    expect(CURRENCIES.map((c) => c.id)).toEqual([
      'lingshi', 'zuanshi', 'jinbi', 'xiayi', 'mingsheng', 'ronglianzhi',
      'wencaizhi', 'yueli', 'zhenyuan', 'xiuwei', 'xianyuanli'
    ])
  })

  it('addCurrency / spendCurrency 覆盖 11 币,未知 id 不认账', () => {
    freshStores()
    const res = useResources()
    res.spiritStone = gn(0)
    res.fame = gn(0)
    for (const c of CURRENCIES) res.addCurrency(c.id, 10)
    for (const c of CURRENCIES) expect(gnValue(res.currencyOf(c.id)), c.id).toBeCloseTo(10)
    // 未知货币不入账、不可扣
    res.addCurrency('gold', 999)
    expect((res.wallet as Record<string, number>).gold).toBeUndefined()
    expect(res.spendCurrency('gold', 1)).toBe(false)
    // 余额不足:一分不动
    expect(res.spendCurrency('jinbi', 999)).toBe(false)
    expect(gnValue(res.currencyOf('jinbi'))).toBeCloseTo(10)
  })

  it('sanitize:wallet 坏字段夹回,未知 / GNum 币不入 wallet', () => {
    freshStores()
    const res = useResources()
    ;(res as unknown as { wallet: unknown }).wallet = { jinbi: -5, wencaizhi: Number.NaN, bogus: 3, lingshi: 999 }
    res.sanitize()
    expect((res.wallet as Record<string, unknown>).jinbi).toBe(0)
    expect((res.wallet as Record<string, unknown>).wencaizhi).toBe(0)
    expect((res.wallet as Record<string, unknown>).bogus).toBeUndefined()
    expect((res.wallet as Record<string, unknown>).lingshi).toBeUndefined()
  })
})

describe('坊市五子功能(§13.2)', () => {
  it('算卦三卦对齐 divine:兑=法宝 / 巽=配件 / 离=秘籍', () => {
    expect(TRIGRAMS.map((t) => t.id)).toEqual(['dui', 'xun', 'li'])
    expect(trigramById('dui')!.kind).toBe('artifact')
    expect(trigramById('xun')!.kind).toBe('accessory')
    expect(trigramById('li')!.kind).toBe('manual')
    expect(manualPageRank(1)).toBe(1)
    expect(manualPageRank(4)).toBe(2)
    expect(manualPageRank(9)).toBe(3)
    expect(TRIGRAM_MANUAL_PAGES).toBe(3)
  })

  it('store 算卦:兑卦走 divine,巽卦出配件,离卦入残页', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const inv = useInventory()
    const p = usePlayer()
    p.major = 3
    res.spiritStone = gn(1e9)

    const dui = market.castTrigram('dui', T0, createRandom(1))
    expect(dui.ok).toBe(true)
    expect(dui.kind).toBe('artifact')
    expect(dui.trigram).toBe('兑卦')

    const itemsBefore = inv.items.length
    const xun = market.castTrigram('xun', T0, createRandom(2))
    expect(xun.ok).toBe(true)
    expect(xun.kind).toBe('accessory')
    expect(inv.items.length).toBe(itemsBefore + 1)

    const li = market.castTrigram('li', T0, createRandom(3))
    expect(li.ok).toBe(true)
    expect(li.kind).toBe('manual')
    expect(li.pages).toBe(TRIGRAM_MANUAL_PAGES)
    expect(res.pageOf(li.pageRank!)).toBe(TRIGRAM_MANUAL_PAGES)
  })

  it('聚宝阁:文采值换门票,每日次数封顶', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const towers = useTowers()
    expect(TREASURE_WENCAI_TICKET_COST).toBe(500)
    expect(TREASURE_DAILY_LIMIT).toBe(3)
    res.addCurrency('wencaizhi', TREASURE_WENCAI_TICKET_COST * 4)
    expect(market.treasureBuy('trial_ticket', T0).ok).toBe(true)
    expect(towers.trialTickets).toBe(1)
    expect(market.treasureBuy('trial_ticket', T0).ok).toBe(true)
    expect(market.treasureBuy('trial_ticket', T0).ok).toBe(true)
    expect(market.treasureBuy('trial_ticket', T0).ok).toBe(false) // 第 4 次超限
    expect(towers.trialTickets).toBe(3)
    // 跨日重置次数
    expect(market.treasureBuy('trial_ticket', T0 + DAY_MS).ok).toBe(true)
  })

  it('聚宝阁:货币不足一分不动', () => {
    freshStores()
    const market = useMarket()
    expect(market.treasureBuy('trial_ticket', T0).ok).toBe(false)
    expect(market.treasureUsed).toBe(0)
  })

  it('客栈:每日 3 次免费帮道侣 + 3 次免费抽碎片,过次付费', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    expect(INN_FREE_AID_PER_DAY).toBe(3)
    expect(INN_FREE_SHARD_PER_DAY).toBe(3)
    let aidOk = 0
    for (let i = 0; i < 4; i++) if (market.innAid(T0).ok) aidOk++
    expect(aidOk).toBe(3)
    expect(gnValue(res.currencyOf('xiayi'))).toBeCloseTo(INN_AID_XIAYI * 3)
    expect(market.innAidLeft).toBe(0)
    // 碎片:3 次免费,第 4 次付费
    res.spiritStone = gn(1e9)
    let free = 0
    for (let i = 0; i < 3; i++) if (market.innShard(T0).free) free++
    expect(free).toBe(3)
    const paid = market.innShard(T0)
    expect(paid.ok).toBe(true)
    expect(paid.free).toBe(false)
  })

  it('客栈产卡:帮道侣 +1、抽碎片 +2,日上限封顶(付费也不越界)', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const comp = useCompanions()
    expect(INN_DAILY_CARD_CAP).toBe(INN_FREE_AID_PER_DAY * INN_AID_CARDS + INN_FREE_SHARD_PER_DAY * INN_SHARD_CARDS)
    // 客栈产卡档随大境界:默认炼气(0) → 下品
    const tier = market.cardTier
    expect(tier).toBe('下品')
    expect(comp.cardCountOf(tier)).toBe(0)
    // 3 次帮道侣(3×1)+ 3 次抽碎片(3×2)= 9 张,恰好用尽日限
    for (let i = 0; i < INN_FREE_AID_PER_DAY; i++) expect(market.innAid(T0).ok).toBe(true)
    for (let i = 0; i < INN_FREE_SHARD_PER_DAY; i++) expect(market.innShard(T0).free).toBe(true)
    expect(comp.cardCountOf(tier)).toBe(INN_DAILY_CARD_CAP)
    expect(market.innCardsLeft).toBe(0)
    // 过次付费抽碎片:灵石照扣,卡不再增 —— 付费买的是阅历,不是刷卡口子
    res.spiritStone = gn(1e9)
    const paid = market.innShard(T0)
    expect(paid.ok).toBe(true)
    expect(paid.free).toBe(false)
    expect(paid.cards).toBe(0)
    expect(comp.cardCountOf(tier)).toBe(INN_DAILY_CARD_CAP)
    // 跨 UTC 0 点解禁
    const next = T0 + DAY_MS
    expect(market.innShard(next).cards).toBe(INN_SHARD_CARDS)
    expect(comp.cardCountOf(tier)).toBe(INN_DAILY_CARD_CAP + INN_SHARD_CARDS)
  })

  it('坊市货架:固定一格人物卡(档随大境界),买下直入道侣账本', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const comp = useCompanions()
    usePlayer().major = 3
    market.ensure(T0)
    // 大境界 3 → 中品档
    expect(market.cardTier).toBe('中品')
    const card = market.rows.find((g) => g.kind === 'card')
    expect(card, '货架少了人物卡这一格').toBeTruthy()
    expect(card!.cardQuality).toBe('中品')
    expect(card!.qty).toBe(MARKET_CARD_QTY)
    // 灵石不足:一分不动
    res.spiritStone = gn(0)
    expect(market.buy(card!.key).ok).toBe(false)
    expect(comp.cardCountOf('中品')).toBe(0)
    // 买下入账;同格当日不能再买第二次
    res.spiritStone = gn(1e12)
    expect(market.buy(card!.key).ok).toBe(true)
    expect(comp.cardCountOf('中品')).toBe(MARKET_CARD_QTY)
    expect(market.buy(card!.key).ok).toBe(false)
    expect(comp.cardCountOf('中品')).toBe(MARKET_CARD_QTY)
  })

  it('鉴宝楼:付灵石出随机档器物', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const inv = useInventory()
    const p = usePlayer()
    p.major = 3
    res.spiritStone = gn(1e9)
    for (let i = 0; i < 8; i++) {
      const r = market.appraise(T0, createRandom(i + 1))
      expect(r.ok).toBe(true)
      expect(r.rank!).toBeGreaterThanOrEqual(APPRAISAL_RANK_MIN)
      expect(r.rank!).toBeLessThanOrEqual(APPRAISAL_RANK_MAX)
    }
    expect(inv.items.length).toBeGreaterThanOrEqual(8)
    expect(market.appraisals).toBe(8)
  })

  it('典当铺:以阅历换灵石,不足 10 起当', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    const p = usePlayer()
    p.major = 3
    expect(PAWN_YUELI_UNIT).toBe(10)
    res.addCurrency('yueli', 25)
    const before = gnValue(res.spiritStone)
    const r = market.pawnDeal(25, T0)
    expect(r.ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeGreaterThan(before)
    expect(gnValue(res.currencyOf('yueli'))).toBe(0)
    expect(market.pawnDeal(5, T0).ok).toBe(false)
    // 纯函数:0 阅历当不出灵石
    expect(gnValue(pawnStone(3, 0))).toBe(0)
  })

  it('侠义兑称号:1.5 万换 1 个,计数接真实 track', () => {
    freshStores()
    const market = useMarket()
    const res = useResources()
    expect(XIAYI_TITLE_COST).toBe(15000)
    const t = titleDef(XIAYI_TITLE_ID)
    expect(t).toBeTruthy()
    expect(t!.req.counter).toBe('xiayiTitles')
    expect(market.exchangeXiayiTitle().ok).toBe(false) // 侠义不足
    res.addCurrency('xiayi', XIAYI_TITLE_COST)
    expect(market.exchangeXiayiTitle().ok).toBe(true)
    expect(gnValue(res.currencyOf('xiayi'))).toBe(0)
    expect(useGame().counters.xiayiTitles).toBe(1)
  })

  it('sanitize:五子功能日次数夹回上限、累计非负', () => {
    freshStores()
    const market = useMarket()
    ;(market as unknown as { innAidUsed: number }).innAidUsed = 99
    ;(market as unknown as { innShardUsed: number }).innShardUsed = -3
    ;(market as unknown as { treasureUsed: number }).treasureUsed = 99
    ;(market as unknown as { pawnDeals: number }).pawnDeals = -2
    market.sanitize()
    expect(market.innAidUsed).toBe(INN_FREE_AID_PER_DAY)
    expect(market.innShardUsed).toBe(0)
    expect(market.treasureUsed).toBe(TREASURE_DAILY_LIMIT)
    expect(market.pawnDeals).toBe(0)
  })
})
