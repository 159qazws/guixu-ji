// 数值平衡复审(2026-10):不是拍脑袋,所有读数都从线上真函数现算 ——
//   expRequirement / baseCultPerSec / growthMultOf / breakthroughBaseRate / stoneByTier。
// 画像:① 单根满资质(天灵根)② 三杂 70(上/伪灵根之间)③ 五杂 70(杂灵根)。
// 画像倍率口径与玩家面板同源:cultPerSec = base × (panel(=1 裸身) + growthMult-1) = base × growthMult。
// 灵石核算用「n 单位」(stoneByTier 的 n),跨阶比值不受 1.9 复利影响;
// 胜率显式假设 0.9(同阶正常发育),结论全部取比值,假设值在比值里约掉。
import { describe, expect, it } from 'vitest'
import { gn, gnValue } from '@/utils/gnum'
import type { CombatantSnap, CombatSkill, SpiritRoot } from '@/types'
import { growthMultOf, impurityBreakthroughPenalty, impurityOf } from './linggenGen'
import {
  baseCultPerSec, breakthroughBaseRate, expRequirement, stoneByTier
} from './formulas'
import { SECRET_REALMS, SECRET_RULES } from '@/data/secretRealms'
import { MARKET_HOT_PREMIUM, MARKET_HOT_QTY, MARKET_MATERIAL_STONE_N, STONE_TIER_GROWTH } from '@/data/constants'
import { fieldRankAt } from '@/data/buildings'
import { hotHomeTier, hotPrice } from './market'
import { entryCostOf, secretLayerReward, secretLayerTier } from './secretRealm'
import { resolveCombat } from './combat'
import { critChanceByLevel, critDamageBonusByLevel } from './battle/fourFormula'
import { BOSSES } from '@/data/tables/bosses'
import {
  ACTION_COST, CRIT_DECAY_PER_LEVEL, CRIT_DMG_DECAY_PER_LEVEL, DEFAULT_BATTLE_YUAN, MAX_ROUNDS,
  SKILL_CYCLE_ROUNDS
} from '@/data/tables/battleConst'
import { createRandom } from '@/utils/random'

const roots = (n: number, apt: number): SpiritRoot[] => {
  const el = ['metal', 'wood', 'water', 'fire', 'earth'] as const
  return Array.from({ length: n }, (_, i) => ({ element: el[i], aptitude: apt }))
}
const PROFILES = [
  { name: '单根满资质', r: roots(1, 100) },
  { name: '三杂70', r: roots(3, 70) },
  { name: '五杂70', r: roots(5, 70) }
]

const SUBS = 10
/** 一大境(10 小层)裸身净挂机秒数:修为需求 ÷(基础修速 × 灵根倍率) */
function majorHours(major: number, gm: number): number {
  let sec = 0
  for (let s = 0; s < SUBS; s++) sec += gnValue(expRequirement(major, s)) / (baseCultPerSec(major, s) * gm)
  return sec / 3600
}
/** 单小层净挂机分钟(s=0 首层 / s=9 圆满破境层) */
function layerMin(major: number, sub: number, gm: number): number {
  return gnValue(expRequirement(major, sub)) / (baseCultPerSec(major, sub) * gm) / 60
}

describe('平衡复审 · 挂机曲线', () => {
  it('输出:画像倍率、每小层/每大境净挂机时长、突破率期望', () => {
    const rows: unknown[] = []
    for (const p of PROFILES) {
      const gm = growthMultOf(p.r)
      const imp = impurityOf(p.r)
      for (let m = 0; m <= 11; m++) {
        const minor0 = Math.max(0.15, breakthroughBaseRate(false, 0) - impurityBreakthroughPenalty(p.r))
        const minor8 = Math.max(0.15, breakthroughBaseRate(false, 8) - impurityBreakthroughPenalty(p.r))
        rows.push({
          画像: p.name, gm: gm.toFixed(2), 境: m,
          首层分: layerMin(m, 0, gm).toFixed(1),
          圆满层分: layerMin(m, 9, gm).toFixed(1),
          整境时: majorHours(m, gm).toFixed(2),
          小关率_首层: minor0.toFixed(3),
          小关率_八层: minor8.toFixed(3),
          杂度: imp.toFixed(3)
        })
      }
    }
    console.table(rows)

    // 汇总:人间 9 境 / 仙界 3 境总时长
    for (const p of PROFILES) {
      const gm = growthMultOf(p.r)
      const mortal = [0,1,2,3,4,5,6,7,8].reduce((a, m) => a + majorHours(m, gm), 0)
      const immortal = [9,10,11].reduce((a, m) => a + majorHours(m, gm), 0)
      console.log(`[时长] ${p.name}(gm=${gm.toFixed(2)}):人间九境 ${mortal.toFixed(1)}h · 仙界三境 ${immortal.toFixed(1)}h · 仙界/人间=${(immortal/mortal).toFixed(2)}`)
    }
  })

  it('突破失败的修为税期望(小关,各画像 s8)', () => {
    for (const p of PROFILES) {
      const gm = growthMultOf(p.r)
      for (const m of [0, 4, 8, 11]) {
        const rate = Math.max(0.15, breakthroughBaseRate(false, 8) - impurityBreakthroughPenalty(p.r))
        const failTaxMin = (1 / rate - 1) * 0.18 * layerMin(m, 8, gm)
        console.log(`[突破税] ${p.name} m${m} 率=${rate.toFixed(3)} 期望失败次数=${(1/rate-1).toFixed(2)} 失败税=${failTaxMin.toFixed(1)}min`)
      }
    }
  })
})

describe('平衡复审 · 灵石收支(每时辰 = 1 小时)', () => {
  it('输出:各阶 单价/历练收入/镇压收入/坊市支出/赏金/建筑', () => {
    const WIN = 0.9
    const rows: unknown[] = []
    for (let t = 1; t <= 12; t++) {
      const unit = gnValue(stoneByTier(t, 1))
      const exploreN = 180 * 3 * WIN          // 20s/遇 × n=3/胜
      const suppressedN = 150                 // 每块镇压地
      // 紧俏货锚在材料主场阶(hotHomeTier),折算回当前阶的 n 等效要乘 1.9^(home-tier)
      const hotN = MARKET_HOT_QTY * MARKET_MATERIAL_STONE_N * MARKET_HOT_PREMIUM
        * STONE_TIER_GROWTH ** (hotHomeTier(t) - t)
      const shelfN = 2 * MARKET_MATERIAL_STONE_N + 2 * 6 * 2 + 20 + hotN
      const bountyN = 120
      rows.push({
        阶: t,
        单石: unit.toFixed(2),
        历练_n: exploreN.toFixed(0),
        坊市整架_n: shelfN.toFixed(0),
        坊市占历练: (shelfN / exploreN).toFixed(2),
        赏金_n: bountyN,
        赏金折合历练分: (bountyN / exploreN * 60).toFixed(1),
        镇压地每块_n: suppressedN,
        材料市价: gnValue(stoneByTier(t, 4)).toFixed(1),
        紧俏单件: (gnValue(hotPrice(t)) / MARKET_HOT_QTY).toFixed(1)
      })
    }
    console.table(rows)
  })

  it('灵石收支不随阶放大:坊市占历练比在最高阶不高于最低阶(n 盈余不随阶滚大)', () => {
    const exploreN = 180 * 3 * 0.9
    const shelfRatioAt = (t: number) => {
      const hotN = MARKET_HOT_QTY * MARKET_MATERIAL_STONE_N * MARKET_HOT_PREMIUM
        * STONE_TIER_GROWTH ** (hotHomeTier(t) - t)
      return (2 * MARKET_MATERIAL_STONE_N + 2 * 6 * 2 + 20 + hotN) / exploreN
    }
    const r1 = shelfRatioAt(1)
    for (let t = 1; t <= 12; t++) {
      expect(shelfRatioAt(t), `t${t} 坊市支出超过历练收入`).toBeLessThan(1)
      expect(shelfRatioAt(t), `t${t} 坊市占历练比高于 t1,净盈余随阶放大`).toBeLessThanOrEqual(r1 + 1e-9)
    }
  })

  it('紧俏货对「其自身品阶主场市价」的真实溢价跨阶恒为 MARKET_HOT_PREMIUM(2026-10 修锚后)', () => {
    for (let t = 1; t <= 12; t++) {
      const rank = fieldRankAt(t)
      const hotRank = Math.max(1, rank - 1)
      const home = hotHomeTier(t)
      // 单价 = 主场阶市价 × 溢价:不再随当前坊市阶复利
      const hotUnit = gnValue(hotPrice(t)) / MARKET_HOT_QTY
      const homeUnit = gnValue(stoneByTier(home, MARKET_MATERIAL_STONE_N))
      const realPremium = hotUnit / homeUnit
      console.log(`[紧俏] t${t} 市品${rank}→紧俏品${hotRank}(主场t${home}):真实溢价 ${realPremium.toFixed(2)}×`)
      expect(realPremium, `t${t} 紧俏真实溢价偏离 2.5× 常量锚`).toBeCloseTo(MARKET_HOT_PREMIUM, 6)
    }
  })

  it('秘境:门票已接 stoneByTier(foeTier,16),收益/门票全表守在 7~18× 窄带(不再跨阶漂移)', () => {
    for (const r of SECRET_REALMS) {
      // 按该秘境**真实层数**合计(2026-10 深化后层数已差异化 3/4/5/6,不再恒 3):
      //   secretLayerReward = stoneByTier(secretLayerTier(foe,layer), round(8×mult×layer))
      // ⚠️ 两条纪律(都踩过):
      //   1. 不能写死 `l <= 3`:层数已差异化 3/4/5/6,写死会**低估**高阶秘境收入,审计失真。
      //   2. 不能在这儿重算 8×mult×l:实现里已加层间衰减 SECRET_LAYER_REWARD_DECAY,
      //      审计自己算 = 与实现分叉 = 审计报的数字是假的。必须调真实函数。
      // ⚠️ 必须调**真实实现** secretLayerReward,不能在这儿重算一遍 8×mult×l:
      //   分叉过一次 —— 实现里已加层间衰减 SECRET_LAYER_REWARD_DECAY,而审计仍按旧式直算,
      //   结果审计报38.9× 而实际早已不是那个数。审计自己算 = 审计失真。
      let rewardStones = 0
      for (let l = 1; l <= r.layers; l++) {
        const tier = secretLayerTier(r, l)
        rewardStones += gnValue(secretLayerReward(Math.min(tier, 12), l, r.rewardMult).stone)
      }
      const entry = gnValue(entryCostOf(r))
      const ratio = rewardStones / entry
      console.log(`[秘境] ${r.name}(m${r.minMajor},foe${r.foeTier},${r.layers}层):门票 ${entry.toFixed(0)} 石 · 通关石收 ${rewardStones.toFixed(0)} 石 · 收益/门票=${ratio.toFixed(1)}×`)
      // 窄带守卫:旧平头数门票下比值 7.1×→618.6×;接线后七座全在带内。
      // 下界防门票贵过收益,上界防高阶秘境重新印钞。
      expect(ratio, `${r.name} 收益/门票 ${ratio.toFixed(1)}× 落出 7~18× 窄带`).toBeGreaterThanOrEqual(7)
      expect(ratio, `${r.name} 收益/门票 ${ratio.toFixed(1)}× 落出 7~18× 窄带`).toBeLessThanOrEqual(18)
    }
  })

  it('秘境规则池 ≥16 且 id 唯一;每条只落在引擎支持的 CombatRules 字段上', () => {
    expect(SECRET_RULES.length).toBeGreaterThanOrEqual(16)
    expect(new Set(SECRET_RULES.map((r) => r.id)).size).toBe(SECRET_RULES.length)
    // 引擎真消费的字段白名单(types/index.ts 的 CombatRules + core/combat.ts 的读取点):
    // 字段名写错 = 规则静默失效,玩家只看到一句唬人的说明。这里逐条守住。
    const allowed = new Set([
      'maxRounds', 'playerAtkMult', 'enemyAtkMult', 'enemyHpMult', 'healMult',
      'shieldCapRatio', 'playerStartHpPct', 'playerExtraMods', 'enemyExtraMods', 'perRounds'
    ])
    const bad: string[] = []
    for (const r of SECRET_RULES) {
      for (const k of Object.keys(r.rules)) if (!allowed.has(k)) bad.push(`${r.id}.${k}`)
    }
    expect(bad, `秘境规则用了引擎不支持的字段:${bad.join(', ')}`).toEqual([])
  })
})

/**
 * 战斗四公式(规格书 §3.1/§3.2/§2.2)的平衡不变量 —— 审计的是**规则骨架**,不是某一版数值。
 * 核心锚点:技巧 > 数值。低战力但只要「抢先手 + 真元达标 + 控制越抗」就能无伤;
 * 反之抗性差一格,再高的攻击也留不住命。这些比值/单调性换装换境都不该翻。
 */
describe('平衡复审 · 战斗四公式不变量(§3/§2.2)', () => {
  it('真元门槛闭合:恒定 2000 × 25 回合,5 回合 = 1 轮回 → 单场需求 10000(§3.1/§21.3)', () => {
    // 八个硬数字:恒定消耗与回合上限原样落位
    expect(ACTION_COST).toBe(2000)
    expect(MAX_ROUNDS).toBe(25)
    expect(SKILL_CYCLE_ROUNDS).toBe(5)
    // 单轮回预算 = 一个轮回的技能开销;兜底真元必须恰好等于它(技能不断档的临界)
    expect(DEFAULT_BATTLE_YUAN).toBe(ACTION_COST * SKILL_CYCLE_ROUNDS)
    expect(DEFAULT_BATTLE_YUAN).toBe(10000)
    // 25 回合满技能 = 5 个轮回 × 单轮回预算 —— 门槛 10000 由此推导,不是拍的
    expect(DEFAULT_BATTLE_YUAN * SKILL_CYCLE_ROUNDS).toBe(MAX_ROUNDS * ACTION_COST)
  })

  it('规格书红线:暴击等级衰减幅度 > 爆伤衰减幅度(§2.2)', () => {
    // 红线靠常量保证:暴击每级衰减必须比爆伤更陡
    expect(CRIT_DECAY_PER_LEVEL).toBeGreaterThan(CRIT_DMG_DECAY_PER_LEVEL)
    // 行为验证:同一越级差下,暴击保留比例 < 爆伤保留比例(暴击掉得更快)
    const lvDiff = 5
    const critKeep = critChanceByLevel(1, lvDiff, CRIT_DECAY_PER_LEVEL)
    const dmgKeep = critDamageBonusByLevel(1, lvDiff, CRIT_DMG_DECAY_PER_LEVEL)
    expect(critKeep).toBeLessThan(dmgKeep)
    // 越级单调受罚:等级差越大,暴击率与爆伤加成都不增反减
    expect(critChanceByLevel(1, 10, CRIT_DECAY_PER_LEVEL)).toBeLessThan(critChanceByLevel(1, 0, CRIT_DECAY_PER_LEVEL))
    expect(critDamageBonusByLevel(1, 10, CRIT_DMG_DECAY_PER_LEVEL))
      .toBeLessThan(critDamageBonusByLevel(1, 0, CRIT_DMG_DECAY_PER_LEVEL))
  })

  it('技巧 > 数值:全 BOSS 表内,越抗控制链 + 抢先手 + 真元达标 = 无伤;抗性差一格则挨打(§3)', () => {
    BOSSES.forEach((boss, i) => {
      // 正确配装:能力值恰好越过该 BOSS 魅惑抗性 1 点(§3.2 严格大于),每回合续控
      const matched: CombatSkill = {
        name: '彩虹', mult: 0.2, rate: 1_000_000,
        controlType: '魅惑', controlValue: boss.resist.魅惑 + 1, controlRounds: 1
      }
      // 高战力 BOSS:一击必杀,但速度低于我方(先手必归我方)
      const foe: CombatantSnap = {
        name: boss.name, attack: gn(999_999), defense: gn(0), maxHp: gn(500),
        speed: boss.speed, mods: {}, skills: [], resists: { 魅惑: boss.resist.魅惑 }
      }
      const probe = (skill: CombatSkill) => resolveCombat(
        {
          name: '低战力队', attack: gn(300), defense: gn(0), maxHp: gn(3000),
          speed: boss.speed + 10, mods: {}, skills: [skill], yuan: 100_000
        },
        foe, createRandom(101 + i), { maxRounds: MAX_ROUNDS }
      )

      const win = probe(matched)
      expect(win.win, `${boss.name}: 越抗控制链该无伤通关(战力低也该赢)`).toBe(true)
      expect(win.playerHpPct, `${boss.name}: 抢先手 + 全程控 → 应做到无伤`).toBe(1)

      // 数值不变、只把能力值降到「≤ 抗性」:控制全失效,高战力 BOSS 反手必杀
      const lose = probe({ ...matched, controlValue: boss.resist.魅惑 })
      expect(lose.playerHpPct, `${boss.name}: 控制能力不越抗 → 控制无效,必定挨打`).toBeLessThan(1)
    })
  })
})
