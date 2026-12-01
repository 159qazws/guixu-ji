import { describe, expect, it } from 'vitest'
import {
  GUBAO, GUBAO_REFINE_MAX, GUBAO_SETS, GUBAO_SLOT_MAX, gubaoAtTier, gubaoInSet
} from '@/data/gubao'
import {
  canRefineGubao, gubaoItemMods, gubaoModsOf, gubaoRefineCost, gubaoRefineScale, gubaoSetBonusOf, gubaoSetRows
} from '@/core/gubao'
import { MAX_MAJOR } from '@/data/realms'
import { gnValue } from '@/utils/gnum'

// 古宝的**唯一结算口径**用例:本体(含养炼放大)/ 额外属性 / 套装档只在这一个函数里算。

const ALLOWED: Record<string, true> = {
  attackPct: true, defensePct: true, hpPct: true, critRate: true, critDamage: true,
  luck: true, cultivationSpeed: true, dropRate: true, damageReduction: true, armorPen: true
}

describe('古宝:数据完整与可达性', () => {
  it('每件都有本体/额外属性,出处阶够得着', () => {
    expect(GUBAO.length).toBeGreaterThan(0)
    for (const g of GUBAO) {
      expect(g.name.length, `${g.id} 缺名`).toBeGreaterThan(0)
      expect(Object.keys(g.base).length, `${g.name} 无本体`).toBeGreaterThan(0)
      expect(Object.keys(g.extra).length, `${g.name} 无额外属性`).toBeGreaterThan(0)
      expect(g.extraAt).toBeGreaterThan(0)
      expect(g.extraAt).toBeLessThanOrEqual(GUBAO_REFINE_MAX)
      expect(g.fromTier).toBeGreaterThanOrEqual(1)
      expect(g.fromTier, `${g.name} 出处阶越界`).toBeLessThanOrEqual(MAX_MAJOR)
      for (const [k, v] of Object.entries({ ...g.base, ...g.extra })) {
        expect(ALLOWED[k], `${g.name} 非法词条键 ${k}`).toBe(true)
        // critDamage 是「暴伤百分点」,与百分比词条不同档,单独放宽
        const cap = k === 'critDamage' ? 0.15 : 0.05
        expect(Math.abs(v as number), `${g.name} 的 ${k} 过大`).toBeLessThanOrEqual(cap)
      }
    }
  })

  it('每套都有成员、档位齐全、词条合法', () => {
    for (const s of GUBAO_SETS) {
      const members = gubaoInSet(s.id)
      expect(members.length, `${s.name} 无成员`).toBeGreaterThan(0)
      expect(s.tiers.length).toBeGreaterThan(0)
      for (const t of s.tiers) {
        expect(t.need).toBeGreaterThan(0)
        expect(t.need).toBeLessThanOrEqual(members.length)
        for (const [k, v] of Object.entries(t.mods)) {
          expect(ALLOWED[k]).toBe(true)
          expect(Math.abs(v as number)).toBeLessThanOrEqual(0.1)
        }
      }
    }
    // 每件都归入真实套装
    const setIds = new Set(GUBAO_SETS.map((s) => s.id))
    for (const g of GUBAO) expect(setIds.has(g.set), `${g.name} 归入未知套装`).toBe(true)
  })

  it('出处闸:区域阶越高可拾越多,最高阶可拾全部', () => {
    expect(gubaoAtTier(1).length).toBeLessThan(GUBAO.length)
    expect(gubaoAtTier(MAX_MAJOR + 5).length).toBe(GUBAO.length)
    let prev = 0
    for (let t = 1; t <= MAX_MAJOR + 5; t++) {
      const n = gubaoAtTier(t).length
      expect(n).toBeGreaterThanOrEqual(prev)
      prev = n
    }
  })
})

describe('古宝:养炼(升级)', () => {
  it('养炼放大本体:每层 +15%,封顶 5 层', () => {
    expect(gubaoRefineScale(0)).toBe(1)
    expect(gubaoRefineScale(1)).toBeCloseTo(1.15, 10)
    expect(gubaoRefineScale(GUBAO_REFINE_MAX)).toBeCloseTo(1.75, 10)
    // 超界夹住
    expect(gubaoRefineScale(99)).toBeCloseTo(gubaoRefineScale(GUBAO_REFINE_MAX), 10)
    expect(gubaoRefineScale(-5)).toBe(1)
  })

  it('本体词条随层数变大;到 extraAt 层解锁额外属性', () => {
    // 取「额外属性键与本体不重合」的一件,才能干净地验证解锁
    const def = GUBAO.find(
      (g) => g.extraAt === 3 && Object.keys(g.extra).every((k) => !(k in g.base)) && Object.keys(g.base).length
    )!
    const baseKey = Object.keys(def.base)[0]
    const at0 = gubaoItemMods(def, 0)[baseKey as never]!
    const at3 = gubaoItemMods(def, 3)[baseKey as never]!
    expect(at3).toBeGreaterThan(at0)
    // 额外属性在 at3 解锁
    const before = gubaoItemMods(def, def.extraAt - 1) as Record<string, number>
    const after = gubaoItemMods(def, def.extraAt) as Record<string, number>
    for (const [k, v] of Object.entries(def.extra)) {
      expect(before[k] ?? 0).toBe(0)
      expect(after[k] ?? 0).toBeCloseTo(v as number, 10)
    }
  })

  it('canRefineGubao:到顶即否,未知 id 否', () => {
    expect(canRefineGubao(GUBAO[0].id, {})).toBe(true)
    expect(canRefineGubao(GUBAO[0].id, { [GUBAO[0].id]: GUBAO_REFINE_MAX })).toBe(false)
    expect(canRefineGubao('gb_nope', {})).toBe(false)
  })

  it('养炼价:走灵石尺度,同件越养越贵且为正', () => {
    const def = GUBAO[0]
    let prev = 0
    for (let lv = 0; lv < GUBAO_REFINE_MAX; lv++) {
      const p = gnValue(gubaoRefineCost(def, lv))
      expect(p).toBeGreaterThan(0)
      expect(p).toBeGreaterThan(prev)
      prev = p
    }
  })
})

describe('古宝:套装(集齐激活)', () => {
  const set = GUBAO_SETS[0]
  const members = gubaoInSet(set.id).map((g) => g.id)

  it('按供奉位计数:未供奉不计', () => {
    expect(gubaoSetBonusOf([], set.id)).toEqual({})
    // 仅收库(不在 equipped)不激活
    const one = gubaoSetBonusOf([members[0]], set.id)
    // 需要 2 件,单件不激活
    expect(Object.keys(one).length).toBe(0)
  })

  it('够档即激活,2 / 4 档可叠加', () => {
    const two = gubaoSetBonusOf(members.slice(0, 2), set.id) as Record<string, number>
    const four = gubaoSetBonusOf(members.slice(0, 4), set.id) as Record<string, number>
    // 2 件档
    for (const [k, v] of Object.entries(set.tiers[0].mods)) expect(two[k] ?? 0).toBeCloseTo(v as number, 10)
    // 4 件档应比 2 件档更强(叠了两档)
    for (const [k, v] of Object.entries(four)) {
      expect(v).toBeGreaterThanOrEqual(two[k] ?? 0)
    }
    expect(four.critRate ?? 0).toBeGreaterThan(0)
  })
})

describe('古宝:合计(唯一结算口径)', () => {
  it('只计供奉位:库中不计,未供奉一分不给', () => {
    const id = GUBAO[0].id
    expect(gubaoModsOf({ owned: [id], equipped: [], refine: {} })).toEqual({})
    expect(Object.keys(gubaoModsOf({ owned: [id], equipped: [id], refine: {} })).length).toBeGreaterThan(0)
  })

  it('未知 id 不炸', () => {
    expect(gubaoModsOf({ owned: ['gb_nope'], equipped: ['gb_nope'], refine: {} })).toEqual({})
  })

  it('setRows 反映收集 / 供奉进度与档亮灭', () => {
    const set = GUBAO_SETS[0]
    const members = gubaoInSet(set.id).map((g) => g.id)
    const rows = gubaoSetRows({ owned: members, equipped: members.slice(0, 2), refine: {} })
    const row = rows.find((r) => r.def.id === set.id)!
    expect(row.collected).toBe(members.length)
    expect(row.equipped).toBe(2)
    expect(row.tierActive[0]).toBe(true)   // 2 件档亮
    expect(row.tierActive[row.tierActive.length - 1]).toBe(false) // 满档未亮
  })

  it('宝位上限是个真数', () => {
    expect(GUBAO_SLOT_MAX).toBeGreaterThan(0)
    expect(GUBAO_SLOT_MAX).toBe(4)
  })
})
