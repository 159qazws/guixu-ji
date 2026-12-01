import { describe, expect, it } from 'vitest'
import {
  collectionGoalAchieved, collectionModsOf, collectionProgress, eraReached, metaExpOf,
  metaLevelDef, metaLevelMods, metaLevelOf, metaProviderMods, prestigeModsOf, prestigeTierOf,
  type CollectionInputs, type MetaStateInputs
} from './metagrowth'
import {
  COLLECTION_GOALS, COLLECTION_TARGETS, ERAS, META_EXP_FINALE, META_EXP_REBIRTH,
  META_EXP_TRIAL_CLEAR, META_EXP_WORLD_CLEAR, META_EXP_WEIGHTS, META_LEVEL_TIERS, PRESTIGE_TIERS
} from '@/data/metagrowth'

// P3 长线成长唯一出口的纯函数守卫:算法单调、比例有界、词条合法且小。

const STAT_KEYS = new Set([
  'attackPct', 'defensePct', 'hpPct', 'speed', 'critRate', 'critDamage', 'dodgeRate', 'accuracy',
  'lifesteal', 'shieldPower', 'damageBonus', 'damageReduction', 'armorPen', 'counterRate',
  'counterDamage', 'comboRate', 'stunRate', 'stunResist', 'regenPerRound', 'executeThreshold',
  'critResist', 'woundBonus', 'weakenResist', 'charmResist', 'sleepResist', 'sealResist',
  'cultivationSpeed', 'qiRegenPct', 'breakthroughRate', 'tribulationResist', 'tribulationShield',
  'tribulationHeal', 'luck', 'dropRate', 'explorationSpeed', 'offlineEfficiency', 'fortune'
])

const EMPTY_COLLECTION: CollectionInputs = { pet: 0, gongfa: 0, artifact: 0, ending: 0, mark: 0, scripture: 0 }

function inputs(over: Partial<MetaStateInputs> = {}): MetaStateInputs {
  return {
    counters: {}, lives: 0, fruit: 0, worldClears: {}, trialClears: 0,
    finaleCleared: false, seasonExp: 0, collection: EMPTY_COLLECTION, ...over
  }
}

describe('修行簿:经验派生与等级', () => {
  it('账号经验随累计行为单调增长', () => {
    const a = metaExpOf(inputs())
    expect(a).toBe(0)
    const b = metaExpOf(inputs({ counters: { battleWins: 10, bossKills: 3 } }))
    expect(b).toBe(10 * META_EXP_WEIGHTS.battleWins + 3 * META_EXP_WEIGHTS.bossKills)
    const c = metaExpOf(inputs({ lives: 2, trialClears: 1, finaleCleared: true, seasonExp: 50 }))
    expect(c).toBe(2 * META_EXP_REBIRTH + 1 * META_EXP_TRIAL_CLEAR + META_EXP_FINALE + 50)
    const d = metaExpOf(inputs({ worldClears: { chiyan: 1, wanren: 2 } }))
    expect(d).toBe(3 * META_EXP_WORLD_CLEAR)
  })

  it('等级门槛单调递增,等级随经验不降', () => {
    let prevExp = -1
    for (const t of META_LEVEL_TIERS) {
      expect(t.exp).toBeGreaterThan(prevExp)
      prevExp = t.exp
    }
    expect(metaLevelOf(0)).toBe(META_LEVEL_TIERS[0].level)
    expect(metaLevelOf(1e9)).toBe(META_LEVEL_TIERS[META_LEVEL_TIERS.length - 1].level)
    let last = 0
    for (let e = 0; e < 30000; e += 137) {
      const lv = metaLevelOf(e)
      expect(lv).toBeGreaterThanOrEqual(last)
      last = lv
    }
  })

  it('等级词条键全合法且幅度很小', () => {
    for (const t of META_LEVEL_TIERS) {
      for (const [k, v] of Object.entries(t.mods)) {
        expect(STAT_KEYS.has(k), `非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${t.name} 的 ${k} 过大`).toBeLessThanOrEqual(0.05)
      }
    }
    // 满级累计词条也应是小幅(三路合起来不破体感)
    const top = metaLevelMods(1e9)
    for (const v of Object.values(top)) expect(v).toBeLessThanOrEqual(0.05)
    expect(metaLevelDef(2)?.name.length).toBeGreaterThan(0)
  })
})

describe('传承:双维派生的阶', () => {
  it('阶门槛非降,阶随转世与道果单调', () => {
    let prevLives = -1, prevFruit = -1
    for (const r of PRESTIGE_TIERS) {
      expect(r.reqLives).toBeGreaterThan(prevLives)
      expect(r.reqFruit).toBeGreaterThanOrEqual(prevFruit)
      prevLives = r.reqLives; prevFruit = r.reqFruit
    }
    expect(prestigeTierOf(0, 0)).toBe(0)
    expect(prestigeTierOf(1, 0)).toBe(1)   // 双维:1 世 + 0 果 → 1 阶
    expect(prestigeTierOf(3, 5)).toBe(2)   // 果够但世不够 → 不越阶
    const top = PRESTIGE_TIERS[PRESTIGE_TIERS.length - 1]
    expect(prestigeTierOf(top.reqLives, top.reqFruit)).toBe(top.tier)
    expect(prestigeTierOf(1e6, 1e6)).toBe(top.tier) // 封顶
  })

  it('阶词条键合法且幅度小', () => {
    for (const r of PRESTIGE_TIERS) {
      for (const [k, v] of Object.entries(r.mods)) {
        expect(STAT_KEYS.has(k), `非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number)).toBeLessThanOrEqual(0.05)
      }
    }
    expect(prestigeModsOf(0, 0)).toEqual({})
    expect(Object.keys(prestigeModsOf(1, 0)).length).toBeGreaterThan(0)
  })
})

describe('收集总目标:完成度有界', () => {
  it('总数取自真实表且为正,比例夹在 0~1', () => {
    for (const total of Object.values(COLLECTION_TARGETS)) expect(total).toBeGreaterThan(0)
    const progress = collectionProgress({ pet: 1e9, gongfa: 1e9, artifact: 1e9, ending: 1e9, mark: 1e9, scripture: 1e9 })
    for (const row of progress) {
      expect(row.ratio).toBe(1)
      expect(row.seen).toBe(row.total)
    }
    const none = collectionProgress(EMPTY_COLLECTION)
    for (const row of none) {
      expect(row.ratio).toBe(0)
      expect(row.seen).toBe(0)
    }
  })

  it('目标达标判定与词条汇总正确', () => {
    const goal = COLLECTION_GOALS.find((g) => g.category === 'pet' && g.ratio === 0.5)!
    const half = collectionProgress({ ...EMPTY_COLLECTION, pet: Math.ceil(COLLECTION_TARGETS.pet * 0.5) })
    expect(collectionGoalAchieved(goal, half)).toBe(true)
    expect(collectionGoalAchieved(goal, collectionProgress(EMPTY_COLLECTION))).toBe(false)
    const mods = collectionModsOf(half)
    for (const [k, v] of Object.entries(mods)) {
      expect(STAT_KEYS.has(k)).toBe(true)
      expect(Math.abs(v as number)).toBeLessThanOrEqual(0.05)
    }
    expect(Object.keys(mods).length).toBeGreaterThan(0)
  })
})

describe('里程碑纪元:达成判定与合并出口', () => {
  it('纪元门槛不越界,达成判定与等级 + 完成度一致', () => {
    for (const era of ERAS) {
      expect(era.minLevel).toBeLessThanOrEqual(META_LEVEL_TIERS[META_LEVEL_TIERS.length - 1].level)
      const low = collectionProgress(EMPTY_COLLECTION)
      expect(eraReached(era, era.minLevel, low)).toBe(false)   // 等级够但完成度不够
      const full = collectionProgress({ pet: 1e9, gongfa: 1e9, artifact: 1e9, ending: 1e9, mark: 1e9, scripture: 1e9 })
      expect(eraReached(era, era.minLevel, full)).toBe(true)
      expect(eraReached(era, era.minLevel - 1, full)).toBe(false)
    }
  })

  it('metaProviderMods 合并三路且键合法、幅度有界', () => {
    const rich: CollectionInputs = {
      pet: Math.ceil(COLLECTION_TARGETS.pet), gongfa: Math.ceil(COLLECTION_TARGETS.gongfa * 0.5),
      artifact: Math.ceil(COLLECTION_TARGETS.artifact), ending: 0, mark: 0, scripture: 0
    }
    const merged = metaProviderMods(inputs({ counters: { bossKills: 999 }, lives: 20, fruit: 30, collection: rich }))
    expect(Object.keys(merged).length).toBeGreaterThan(0)
    for (const [k, v] of Object.entries(merged)) {
      expect(STAT_KEYS.has(k), `非法词条键 ${k}`).toBe(true)
      expect(Math.abs(v as number), `合并后 ${k} 过大`).toBeLessThanOrEqual(0.2)
    }
    // 空进度 → 无加成,不白送
    expect(metaProviderMods(inputs())).toEqual({})
  })
})
