import { describe, expect, it } from 'vitest'
import { XUYUAN, xuYuanDef } from '@/data/xuYuan'
import { xuYuanCost, xuYuanDone, xuYuanModsOf, xuYuanProgress, xuYuanRows } from '@/core/xuYuan'
import { gnValue } from '@/utils/gnum'

// 心愿的**唯一结算口径**用例:许愿价 / 达成判定 / 还愿词条只在这一个模块里算。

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

describe('心愿:数据完整与可达性', () => {
  it('每愿都有计数器/阈值/还愿词条,目标为正、词条合法且小额', () => {
    expect(XUYUAN.length).toBeGreaterThan(0)
    for (const x of XUYUAN) {
      expect(x.name.length, `${x.id} 缺名`).toBeGreaterThan(0)
      expect(x.counter.length, `${x.name} 无计数器`).toBeGreaterThan(0)
      expect(x.target, `${x.name} 阈值非正`).toBeGreaterThan(0)
      expect(x.costN, `${x.name} 无许愿价`).toBeGreaterThan(0)
      expect(Object.keys(x.rewardMods).length, `${x.name} 无还愿词条`).toBeGreaterThan(0)
      for (const [k, v] of Object.entries(x.rewardMods)) {
        expect(ALLOWED[k], `${x.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${x.name} 的 ${k} 过大`).toBeLessThanOrEqual(capOf(k))
      }
    }
    expect(xuYuanDef('xy_nope')).toBeUndefined()
  })

  it('合计后每键不超过 0.20(长线红线)', () => {
    const all = XUYUAN.map((x) => x.id)
    const sum = xuYuanModsOf(all) as Record<string, number>
    for (const [k, v] of Object.entries(sum)) {
      const cap = k === 'speed' ? 20 : (k === 'critDamage' ? 0.4 : 0.2)
      expect(Math.abs(v), `心愿合计 ${k} 超红线`).toBeLessThanOrEqual(cap)
    }
  })

  it('许愿价:走灵石尺度且为正', () => {
    for (const x of XUYUAN) expect(gnValue(xuYuanCost(x))).toBeGreaterThan(0)
  })
})

describe('心愿:达成判定', () => {
  it('xuYuanDone:计数达阈值即真', () => {
    const def = XUYUAN[0]
    expect(xuYuanDone(def, {})).toBe(false)
    expect(xuYuanDone(def, { [def.counter]: def.target - 1 })).toBe(false)
    expect(xuYuanDone(def, { [def.counter]: def.target })).toBe(true)
    // 计数缺失/非数不炸
    expect(xuYuanDone(def, { [def.counter]: Number.NaN })).toBe(false)
  })

  it('xuYuanProgress:夹到 [0, target]', () => {
    const def = XUYUAN[0]
    const p = xuYuanProgress(def, { [def.counter]: def.target + 999 })
    expect(p.cur).toBe(def.target)
    expect(p.ratio).toBeCloseTo(1, 10)
    expect(xuYuanProgress(def, {}).cur).toBe(0)
  })
})

describe('心愿:还愿词条(唯一结算口径)', () => {
  it('只算已还愿:许了未还愿一分不给', () => {
    const def = XUYUAN[0]
    expect(xuYuanModsOf([])).toEqual({})
    expect(xuYuanModsOf(['xy_nope'])).toEqual({})
    const on = xuYuanModsOf([def.id]) as Record<string, number>
    for (const [k, v] of Object.entries(def.rewardMods)) expect(on[k]).toBeCloseTo(v as number, 10)
  })

  it('多愿叠加', () => {
    const [a, b] = XUYUAN
    const aKey = Object.keys(a.rewardMods)[0]
    const bKey = Object.keys(b.rewardMods)[0]
    expect(aKey).not.toBe(bKey)                        // 前两愿词条键不同,便于断言
    const mods = xuYuanModsOf([a.id, b.id]) as Record<string, number>
    expect(mods[aKey]).toBeCloseTo((a.rewardMods as Record<string, number>)[aKey], 10)
    expect(mods[bKey]).toBeCloseTo((b.rewardMods as Record<string, number>)[bKey], 10)
  })

  it('经合计后每键仍 ≤0.20(与所有愿叠加的最坏情形)', () => {
    const sum = xuYuanModsOf(XUYUAN.map((x) => x.id)) as Record<string, number>
    for (const [k, v] of Object.entries(sum)) {
      if (k === 'speed') continue
      expect(Math.abs(v)).toBeLessThanOrEqual(k === 'critDamage' ? 0.4 : 0.2)
    }
  })
})

describe('心愿:逐愿读数', () => {
  it('xuYuanRows:反映许愿/达成/还愿三态', () => {
    const def = XUYUAN[0]
    const counters = { [def.counter]: def.target }
    const rows = xuYuanRows(counters, [def.id], [def.id])
    const row = rows.find((r) => r.def.id === def.id)!
    expect(row.wished).toBe(true)
    expect(row.fulfilled).toBe(true)
    expect(row.done).toBe(true)
    // 未许愿的那条
    const other = rows.find((r) => r.def.id !== def.id)!
    expect(other.wished).toBe(false)
    expect(other.fulfilled).toBe(false)
  })
})
