import { describe, expect, it } from 'vitest'
import {
  BASIC_ATTACK, computeDamage, critChanceOf, critDamageBonusOf, DEFAULT_BATTLE_CFG, effectiveLevelDiff,
  resolveBattle, type Actor, type BattleCfg, type Resists, type SkillLike
} from '@/core/battle/fourFormula'
import { MAX_ROUNDS } from '@/data/tables/battleConst'
import { BOSSES } from '@/data/tables/bosses'
import { skillById } from '@/data/tables/skills'
import { mulberry32 } from '@/utils/random'

// 验收锚点 C/D(规格书 §3.3 / §3.1 / §3.2 / §2.2)

const ZERO_RESIST: Resists = { 眩晕: 0, 虚弱: 0, 魅惑: 0, 昏睡: 0, 禁法: 0 }

function actor(over: Partial<Actor> = {}): Actor {
  return {
    name: 'A', level: 1, hp: 1000, maxHp: 1000, yuan: 20000, atk: 100, defense: 0, speed: 10,
    critRate: 0, critDamage: 0, hit: 1, penetration: 0,
    resist: { ...ZERO_RESIST }, skills: [BASIC_ATTACK], ...over
  }
}

describe('战斗四公式引擎', () => {
  it('C. 复现社区模板:彩虹无伤通关散财童子(§3.3)', () => {
    const hanbing = skillById('hanbingjue')!
    const caihong = skillById('caihong')!
    const bossDef = BOSSES.find((b) => b.id === 'sancaitongzi')!
    // 主角 + 道侣 出战单元(§3.1):技能位 1=寒冰诀、4=彩虹;道侣真元 ≥10000 且装备彩虹。
    // 本引擎 1v1,合并单元需覆盖 25 回合 × 2000 = 50000 真元(主角与道侣各 ≥10000 的合力),故给 60000。
    const team = actor({
      name: '主角+道侣', level: bossDef.level + 1, hp: 8000, maxHp: 8000, yuan: 60000,
      atk: 2000, defense: 200, speed: 30, critRate: 0.2, critDamage: 1.0, hit: 1,
      skills: [hanbing, caihong]
    })
    const boss = actor({
      name: '散财童子', level: bossDef.level, hp: 9000, maxHp: 9000, yuan: 20000,
      atk: 3000, defense: 100, speed: bossDef.speed, critRate: 0.1, critDamage: 1.0, hit: 1,
      resist: { ...bossDef.resist, penetration: 0, evade: 0 }, skills: [BASIC_ATTACK]
    })

    const res = resolveBattle(team, boss, DEFAULT_BATTLE_CFG, mulberry32(20261005))

    expect(res.win).toBe(true)
    expect(res.rounds).toBeLessThanOrEqual(MAX_ROUNDS)
    // 无伤:主角与道侣 hp 完全未掉(魅惑链控)
    expect(res.attackerHp).toBe(team.maxHp)
    expect(team.hp).toBe(team.maxHp)
    // 控制链确实发生:散财童子被跳过行动
    expect(res.log.some((l) => l.text.includes('跳过行动'))).toBe(true)
    // 彩虹能力值必须严格大于散财童子魅惑抗性
    expect(caihong.controlValue!).toBeGreaterThan(bossDef.resist.魅惑)
  })

  it('D. 真元 1999 → 本回合只能普攻且不消耗真元(§3.1)', () => {
    const skill = skillById('yujianshu')!
    const atk = actor({ name: 'P', yuan: 1999, atk: 0, skills: [skill] })
    const def = actor({ name: 'E', yuan: 0, atk: 0, hp: 100000, maxHp: 100000 })
    const res = resolveBattle(atk, def, DEFAULT_BATTLE_CFG, mulberry32(1))
    const pActions = res.log.filter((l) => l.actor === 'P' && l.text.includes('伤害'))
    expect(pActions.length).toBe(MAX_ROUNDS)
    expect(pActions.every((l) => l.text.includes('普攻'))).toBe(true)
    expect(atk.yuan).toBe(1999)
  })

  it('D. 真元 10000 → 恰好 5 次技能循环后耗尽(§3.1 5 回合 = 1 轮回)', () => {
    const skill = skillById('yujianshu')!
    const atk = actor({ name: 'P', yuan: 10000, atk: 0, skills: [skill] })
    const def = actor({ name: 'E', yuan: 0, atk: 0, hp: 100000, maxHp: 100000 })
    const cfg: BattleCfg = { ...DEFAULT_BATTLE_CFG, maxRounds: 6 }
    const res = resolveBattle(atk, def, cfg, mulberry32(2))
    const pActions = res.log.filter((l) => l.actor === 'P' && l.text.includes('伤害'))
    expect(pActions.length).toBe(6)
    expect(pActions.filter((l) => l.text.includes('御剑术')).length).toBe(5)
    expect(pActions.filter((l) => l.text.includes('普攻')).length).toBe(1)
    expect(atk.yuan).toBe(0)
  })

  it('D. 25 回合双方满血未死 → win=false 且 reason=ROUND_LIMIT(§3.1)', () => {
    const atk = actor({ name: 'P', atk: 0, hp: 5000, maxHp: 5000, yuan: 0 })
    const def = actor({ name: 'E', atk: 0, hp: 5000, maxHp: 5000, yuan: 0 })
    const res = resolveBattle(atk, def, DEFAULT_BATTLE_CFG, mulberry32(3))
    expect(res.win).toBe(false)
    expect(res.reason).toBe('ROUND_LIMIT')
    expect(res.rounds).toBe(MAX_ROUNDS)
    expect(res.attackerHp).toBe(5000)
    expect(res.defenderHp).toBe(5000)
  })

  it('D. 控制能力 49 ≤ 抗性 50 → log 含「抗性不足」且目标未被控(§3.2)', () => {
    const weak: SkillLike = { ...skillById('caihong')!, controlValue: 49 }
    const atk = actor({ name: 'P', yuan: 20000, atk: 0, skills: [weak] })
    const def = actor({ name: 'E', hp: 100000, maxHp: 100000, yuan: 0, atk: 0, resist: { ...ZERO_RESIST, 魅惑: 50 } })
    const res = resolveBattle(atk, def, DEFAULT_BATTLE_CFG, mulberry32(4))
    expect(res.log.some((l) => l.text.includes('抗性不足'))).toBe(true)
    expect(def.controlledType).toBeUndefined()
    expect(def.controlledUntilRound ?? 0).toBeLessThan(1)
  })

  it('D. 控制能力 51 > 抗性 50 → 控制生效(§3.2)', () => {
    const strong: SkillLike = { ...skillById('caihong')!, controlValue: 51 }
    const atk = actor({ name: 'P', yuan: 20000, atk: 0, skills: [strong] })
    const def = actor({ name: 'E', hp: 100000, maxHp: 100000, yuan: 20000, atk: 0, resist: { ...ZERO_RESIST, 魅惑: 50 } })
    const res = resolveBattle(atk, def, DEFAULT_BATTLE_CFG, mulberry32(5))
    expect(res.log.some((l) => l.text.includes('控制生效'))).toBe(true)
    expect(def.controlledUntilRound!).toBeGreaterThanOrEqual(1)
  })

  it('D. levelDownPenalty(除咒丹)使有效等级差 −1(§2.2)', () => {
    const d = actor({ level: 30 })
    expect(effectiveLevelDiff(actor({ level: 40 }), d)).toBe(10)
    expect(effectiveLevelDiff(actor({ level: 40, levelDownPenalty: 1 }), d)).toBe(9)
  })

  it('D. 命中不足时 computeDamage 返回 0(§2.2)', () => {
    const a = actor({ hit: 0, atk: 1000 })
    const d = actor({ resist: { ...ZERO_RESIST, evade: 1 } })
    expect(computeDamage(a, BASIC_ATTACK, d, DEFAULT_BATTLE_CFG, () => 0.5)).toBe(0)
  })

  it('D. 越级时暴击率下降、爆伤加成衰减(§2.2 单调性)', () => {
    const a = actor({ level: 50, critRate: 0.5, critDamage: 1.5 })
    const same = actor({ level: 50 })
    const over = actor({ level: 30 })
    expect(critChanceOf(a, same, DEFAULT_BATTLE_CFG)).toBeGreaterThan(critChanceOf(a, over, DEFAULT_BATTLE_CFG))
    expect(critDamageBonusOf(a, same, DEFAULT_BATTLE_CFG)).toBeGreaterThan(critDamageBonusOf(a, over, DEFAULT_BATTLE_CFG))
  })
})
