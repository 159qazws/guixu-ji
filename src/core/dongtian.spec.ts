import { describe, expect, it } from 'vitest'
import { DONGTIAN, DONGTIAN_SLOT_MAX, dongtianDef } from '@/data/dongtian'
import { dongtianCost, dongtianModsOf, dongtianRows, housedOf } from '@/core/dongtian'
import { MAX_MAJOR } from '@/data/realms'
import { gnValue } from '@/utils/gnum'

// 洞天福地的**唯一结算口径**用例:开辟价 / 合计词条只在这一个模块里算。

const ALLOWED: Record<string, true> = {
  attackPct: true, defensePct: true, hpPct: true, speed: true, critRate: true,
  critDamage: true, luck: true, cultivationSpeed: true, damageReduction: true,
  armorPen: true, dropRate: true
}
function capOf(k: string): number {
  if (k === 'speed') return 10
  if (k === 'critDamage') return 0.15
  return 0.05
}

describe('洞天:数据完整与可达性', () => {
  it('每洞都有门槛/开辟价/词条,门槛够得着、词条合法且小额', () => {
    expect(DONGTIAN.length).toBeGreaterThan(0)
    for (const d of DONGTIAN) {
      expect(d.name.length, `${d.id} 缺名`).toBeGreaterThan(0)
      expect(Object.keys(d.mods).length, `${d.name} 无本体词条`).toBeGreaterThan(0)
      expect(d.reqMajor).toBeGreaterThanOrEqual(1)
      expect(d.reqMajor, `${d.name} 门槛越界`).toBeLessThanOrEqual(MAX_MAJOR)
      expect(d.costN, `${d.name} 无开辟价`).toBeGreaterThan(0)
      for (const [k, v] of Object.entries(d.mods)) {
        expect(ALLOWED[k], `${d.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${d.name} 的 ${k} 过大`).toBeLessThanOrEqual(capOf(k))
      }
    }
    expect(dongtianDef('dt_nope')).toBeUndefined()
  })

  it('门槛梯度向后排开(中后期才立得起来)', () => {
    const tiers = DONGTIAN.map((d) => d.reqMajor)
    expect(Math.min(...tiers)).toBeGreaterThanOrEqual(4)     // 前期不掺和
    expect(Math.max(...tiers)).toBeLessThanOrEqual(MAX_MAJOR)
  })

  it('开辟价:走灵石尺度,门槛越高越贵且为正', () => {
    for (const d of DONGTIAN) expect(gnValue(dongtianCost(d))).toBeGreaterThan(0)
    const low = dongtianDef('dt_qingwei')!
    const high = dongtianDef('dt_taichu')!
    expect(gnValue(dongtianCost(high))).toBeGreaterThan(gnValue(dongtianCost(low)))
  })

  it('府位上限合理(至少一处、少于全表)', () => {
    expect(DONGTIAN_SLOT_MAX).toBeGreaterThanOrEqual(1)
    expect(DONGTIAN_SLOT_MAX).toBeLessThan(DONGTIAN.length)
  })
})

describe('洞天:安府清单归一与合计', () => {
  it('housedOf:只留真实 id、去重、不超府位', () => {
    const ids = DONGTIAN.map((d) => d.id)
    expect(housedOf({ owned: [], housed: ['dt_nope'] })).toEqual([])
    expect(housedOf({ owned: [], housed: [ids[0], ids[0]] })).toEqual([ids[0]])
    // 超上限被截
    expect(housedOf({ owned: [], housed: ids }).length).toBe(DONGTIAN_SLOT_MAX)
  })

  it('合计只算在府的:开辟了不安一分不给', () => {
    const d = dongtianDef('dt_qingwei')!
    expect(dongtianModsOf({ owned: [d.id], housed: [] })).toEqual({})
    const on = dongtianModsOf({ owned: [d.id], housed: [d.id] }) as Record<string, number>
    for (const [k, v] of Object.entries(d.mods)) expect(on[k]).toBeCloseTo(v as number, 10)
  })

  it('未知 id 不炸;超府位的部分不计入', () => {
    expect(dongtianModsOf({ owned: [], housed: ['dt_nope'] })).toEqual({})
    const ids = DONGTIAN.map((d) => d.id)
    const mods = dongtianModsOf({ owned: ids, housed: ids }) as Record<string, number>
    // 只算前 DONGTIAN_SLOT_MAX 个的词条键
    const first = dongtianDef(ids[0])!
    for (const [k, v] of Object.entries(first.mods)) expect(mods[k]).toBeCloseTo(v as number, 10)
    // 末位那洞的词条键不应出现(被截掉了)
    const last = dongtianDef(ids[ids.length - 1])!
    const lastKey = Object.keys(last.mods)[0]
    const included = ids.slice(0, DONGTIAN_SLOT_MAX).some((id) => Object.keys(dongtianDef(id)!.mods).includes(lastKey))
    if (!included) expect(mods[lastKey] ?? 0).toBe(0)
  })
})

describe('洞天:逐洞读数', () => {
  it('dongtianRows:标出开辟与在府两态', () => {
    const d = dongtianDef('dt_biyou')!
    const rows = dongtianRows({ owned: [d.id], housed: [d.id] })
    expect(rows.length).toBe(DONGTIAN.length)
    const r = rows.find((x) => x.def.id === d.id)!
    expect(r.owned).toBe(true)
    expect(r.housed).toBe(true)
    // 期余洞天皆未开辟
    const other = rows.find((x) => x.def.id !== d.id)!
    expect(other.owned).toBe(false)
    expect(other.housed).toBe(false)
  })
})
