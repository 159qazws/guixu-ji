import { describe, expect, it } from 'vitest'
import type { CombatPolicy, CombatSkill } from '@/types'
import {
  choosePolicyAction, conditionMatches, describePolicyRule, normalizeCombatPolicy, policyRuleMatches
} from './combatPolicy'

const skills: CombatSkill[] = [
  { name: '斩', mult: 2.2, rate: 100 },
  { name: '回春', mult: 0.6, rate: 100, heal: 0.25 },
  { name: '结盾', mult: 0.5, rate: 100, shield: 0.3 },
  { name: '定身', mult: 0.4, rate: 100, controlType: '昏睡', controlValue: 8 }
]

const ctx = (over: Partial<Parameters<typeof choosePolicyAction>[1]> = {}) => ({
  hpPct: 0.5, enemyHpPct: 0.5, round: 1, yuan: 5000,
  enemyControlled: false, allyPresent: false, ...over
})

describe('combatPolicy.normalize', () => {
  it('空/坏输入一律 null,不把空策略当成「永远普攻」', () => {
    expect(normalizeCombatPolicy(null)).toBeNull()
    expect(normalizeCombatPolicy({})).toBeNull()
    expect(normalizeCombatPolicy({ rules: 'x' })).toBeNull()
    expect(normalizeCombatPolicy({ rules: [] })).toBeNull()
  })

  it('最多 5 条,单条最多 3 个条件,百分比兼容 40 与 0.4', () => {
    const raw = {
      rules: Array.from({ length: 8 }, (_, i) => ({
        id: `r${i}`,
        when: Array.from({ length: 5 }, () => ({ kind: 'hpBelow', value: 40 })),
        action: { kind: 'best', by: 'heal' }
      }))
    }
    const p = normalizeCombatPolicy(raw)
    expect(p?.rules.length).toBe(5)
    expect(p?.rules[0].when.length).toBe(3)
    expect(p?.rules[0].when[0].value).toBeCloseTo(0.4)
  })

  it('未知条件整条丢弃:少一个条件会放宽规则', () => {
    const p = normalizeCombatPolicy({
      rules: [{ when: [{ kind: 'hpBelow', value: 0.4 }, { kind: 'nope' }], action: { kind: 'basic' } }]
    })
    expect(p).toBeNull()
  })

  it('传技能池时,已换掉的旧招式规则被剔除', () => {
    const p = normalizeCombatPolicy({
      rules: [
        { when: [{ kind: 'hpBelow', value: 0.4 }], action: { kind: 'skill', name: '失传剑' } },
        { when: [{ kind: 'hpBelow', value: 0.4 }], action: { kind: 'skill', name: '回春' } }
      ]
    }, skills)
    expect(p?.rules.length).toBe(1)
    expect(p?.rules[0].action).toEqual({ kind: 'skill', name: '回春' })
  })
})

describe('combatPolicy.choose', () => {
  it('条件按 AND 判定,比例/回合/控制都生效', () => {
    const c = { kind: 'hpBelow' as const, value: 0.4 }
    expect(conditionMatches(c, ctx({ hpPct: 0.39 }))).toBe(true)
    expect(conditionMatches(c, ctx({ hpPct: 0.41 }))).toBe(false)
    expect(conditionMatches({ kind: 'roundAtLeast', value: 3 }, ctx({ round: 3 }))).toBe(true)
    expect(conditionMatches({ kind: 'enemyControlled' }, ctx({ enemyControlled: true }))).toBe(true)
  })

  it('从上到下,第一条命中即止', () => {
    const p: CombatPolicy = {
      rules: [
        { id: 'a', when: [{ kind: 'hpBelow', value: 0.6 }], action: { kind: 'best', by: 'heal' } },
        { id: 'b', when: [{ kind: 'hpBelow', value: 0.6 }], action: { kind: 'best', by: 'mult' } }
      ]
    }
    const d = choosePolicyAction(skills, ctx({ hpPct: 0.5 }), p)
    expect(d?.rule.id).toBe('a')
    expect(d?.skill?.name).toBe('回春')
  })

  it('无规则命中返回 null,让引擎回落到旧随机', () => {
    const p: CombatPolicy = {
      rules: [{ id: 'a', when: [{ kind: 'hpBelow', value: 0.1 }], action: { kind: 'best', by: 'mult' } }]
    }
    expect(choosePolicyAction(skills, ctx({ hpPct: 0.9 }), p)).toBeNull()
  })

  it('basic 是「命中并普攻」,与「没命中」必须分得开', () => {
    const p: CombatPolicy = {
      rules: [{ id: 'a', when: [{ kind: 'roundAtLeast', value: 2 }], action: { kind: 'basic' } }]
    }
    const d = choosePolicyAction(skills, ctx({ round: 2 }), p)
    expect(d).not.toBeNull()
    expect(d?.skill).toBeNull()
  })

  it('best.control 命中控制招式;没有则让下一条规则接手', () => {
    const p: CombatPolicy = {
      rules: [
        { id: 'a', when: [{ kind: 'roundAtLeast', value: 1 }], action: { kind: 'best', by: 'control' } },
        { id: 'b', when: [{ kind: 'roundAtLeast', value: 1 }], action: { kind: 'best', by: 'mult' } }
      ]
    }
    const d = choosePolicyAction(skills, ctx(), p)
    expect(d?.rule.id).toBe('a')
    expect(d?.skill?.name).toBe('定身')

    const noControl = choosePolicyAction(skills.filter((s) => s.name !== '定身'), ctx(), p)
    expect(noControl?.rule.id).toBe('b')
  })

  it('描述文本可读,且不参与判定', () => {
    const r = { id: 'a', when: [{ kind: 'hpBelow' as const, value: 0.4 }], action: { kind: 'best' as const, by: 'heal' as const } }
    expect(policyRuleMatches(r, ctx({ hpPct: 0.3 }))).toBe(true)
    expect(describePolicyRule(r)).toContain('己方气血 < 40%')
    expect(describePolicyRule(r)).toContain('最强回春')
  })
})
