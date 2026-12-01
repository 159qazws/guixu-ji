import { describe, expect, it } from 'vitest'
import { PREP_NAMES, PREP_STAR_TEXT, tribulationPlan, verdictLabel } from './tribulationDecision'
import type { TribulationPanel } from './tribulation'
import { tribulationWaves } from './formulas'
import { tribulationKind } from './tribulation'
import { PILLS } from '@/data/pills'

const bare = (): TribulationPanel => ({ resist: 0, pool: 1, regenFrac: 0, parts: [] })

describe('劫前决策层', () => {
  it('四维齐全,且星槽读数与原始值同向', () => {
    const weak = tribulationPlan(bare(), 3)
    const strong = tribulationPlan({ resist: 0.5, pool: 1.4, regenFrac: 0.05, parts: [] }, 3)
    for (const k of ['guard', 'sustain', 'resist'] as const) {
      expect(strong.prep[k]).toBeGreaterThanOrEqual(weak.prep[k])
    }
    expect(strong.verdict).not.toBe('danger')
  })

  it('一无所有时给出凶判,并说清风险', () => {
    const p = tribulationPlan(bare(), 6)
    expect(p.verdict).toBe('danger')
    expect(p.risks.length).toBeGreaterThan(0)
    expect(p.advice).toContain('道消')
  })

  it('禁疗劫里,回血一滴不算 —— 与结算同一条红线', () => {
    // 找到一个大境界,其劫型是逆流劫(noHeal)
    let major = 0
    for (let i = 0; i < 40; i++) if (tribulationKind(i).noHeal) { major = i; break }
    const kind = tribulationKind(major)
    expect(kind.noHeal).toBe(true)
    const withRegen = tribulationPlan({ resist: 0, pool: 1, regenFrac: 0.08, parts: [] }, major)
    const without = tribulationPlan(bare(), major)
    // 禁疗之下,每波恢复不进账,余量不该因为 regenFrac 而变好
    expect(withRegen.margin).toBeCloseTo(without.margin, 6)
  })

  it('劫型与波数取自同一处,不另算一份', () => {
    for (const major of [0, 3, 6, 9, 12]) {
      const p = tribulationPlan(bare(), major)
      expect(p.kind.id).toBe(tribulationKind(major).id)
      expect(p.waves).toBe(tribulationWaves(major))
    }
  })

  it('起手最重的劫会被标出来', () => {
    let major = -1
    for (let i = 0; i < 40; i++) if (tribulationKind(i).frontLoaded) { major = i; break }
    expect(major).toBeGreaterThanOrEqual(0)
    expect(tribulationPlan(bare(), major).waveShape).toBe('frontLoaded')
  })

  it('星槽文本与四维名称稳定', () => {
    expect(Object.keys(PREP_NAMES)).toHaveLength(4)
    expect(PREP_STAR_TEXT[0]).toBe('·')
    expect(PREP_STAR_TEXT[3]).toBe('✧✧✧')
    expect(verdictLabel('danger')).toBe('凶')
    expect(verdictLabel('easy')).toBe('易')
  })

  // ---------- 备劫清单(P3) ----------

  it('清单四种维度齐全,且「补齐的出处」都是真注册的物品', () => {
    const p = tribulationPlan(bare(), 3)
    expect(p.checklist.map((x) => x.key)).toEqual(['guard', 'sustain', 'resist', 'burst'])
    // 凡给出补法的,其 to 必须是真实存在的丹药 id —— 不许指向一个查无此物
    for (const it of p.checklist) {
      if (it.to) {
        expect(PILLS.some((x) => x.id === it.to), `${it.key} 指向了不存在的物品 ${it.to}`).toBe(true)
      }
    }
  })

  it('一无所有时护持/恢复/抗性俱缺,护持与恢复给出可直购的备劫符', () => {
    const p = tribulationPlan(bare(), 3)
    const byKey = Object.fromEntries(p.checklist.map((x) => [x.key, x]))
    expect(byKey.guard.state).toBe('missing')
    expect(byKey.resist.state).toBe('missing')
    expect(byKey.guard.prepId).toBe('ward')
    expect(byKey.sustain.prepId).toBe('temper')
  })

  it('四维备足时不再提示补法', () => {
    const p = tribulationPlan({ resist: 0.5, pool: 1.6, regenFrac: 0.06, parts: [] }, 3)
    const byKey = Object.fromEntries(p.checklist.map((x) => [x.key, x]))
    expect(byKey.guard.state).toBe('ready')
    expect(byKey.guard.to).toBe('')
    expect(byKey.guard.prepId).toBeUndefined()
  })

  it('禁疗劫里恢复一栏不再劝补 —— 补了也进不了账', () => {
    let major = 0
    for (let i = 0; i < 40; i++) if (tribulationKind(i).noHeal) { major = i; break }
    const p = tribulationPlan(bare(), major)
    const sustain = p.checklist.find((x) => x.key === 'sustain')!
    expect(sustain.to).toBe('')
    expect(sustain.prepId).toBeUndefined()
    expect(sustain.how).toContain('禁绝生机')
  })

  it('爆发一维只作提示,不给补法', () => {
    const p = tribulationPlan(bare(), 3)
    const burst = p.checklist.find((x) => x.key === 'burst')!
    expect(burst.to).toBe('')
    expect(burst.prepId).toBeUndefined()
  })
})
