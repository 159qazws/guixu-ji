import { describe, expect, it } from 'vitest'
import {
  SHENTAI_COMBOS, SHENTAI_SLOT_MAX, SHENTONG, shentongAtTier, shentongDef
} from '@/data/shentai'
import {
  canUpgradeShentong, shentaiComboMods, shentaiComboRows, shentaiModsOf,
  shentongItemMods, shentongUpgradeCost
} from '@/core/shentai'
import { MAX_MAJOR } from '@/data/realms'
import { gnValue } from '@/utils/gnum'

// 神台·神通的**唯一结算口径**用例:本体(含升级)/ 组合档只在这一个函数里算。

const ALLOWED: Record<string, true> = {
  attackPct: true, defensePct: true, hpPct: true, speed: true, critRate: true,
  critDamage: true, luck: true, cultivationSpeed: true, damageReduction: true,
  armorPen: true, dropRate: true
}
/** 各键上限:speed 是平值、critDamage 是暴伤百分点,与百分比词条不同档 */
function capOf(k: string): number {
  if (k === 'speed') return 10
  if (k === 'critDamage') return 0.15
  return 0.05
}

describe('神台:数据完整与可达性', () => {
  it('每门神通都有本体/每级/封顶,出处阶够得着', () => {
    expect(SHENTONG.length).toBeGreaterThan(0)
    for (const s of SHENTONG) {
      expect(s.name.length, `${s.id} 缺名`).toBeGreaterThan(0)
      expect(Object.keys(s.base).length, `${s.name} 无本体`).toBeGreaterThan(0)
      expect(Object.keys(s.perLevel).length, `${s.name} 无每级`).toBeGreaterThan(0)
      expect(s.maxLevel).toBeGreaterThan(0)
      expect(s.fromTier).toBeGreaterThanOrEqual(1)
      expect(s.fromTier, `${s.name} 出处阶越界`).toBeLessThanOrEqual(MAX_MAJOR)
      for (const [k, v] of Object.entries({ ...s.base, ...s.perLevel })) {
        expect(ALLOWED[k], `${s.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${s.name} 的 ${k} 过大`).toBeLessThanOrEqual(capOf(k))
      }
    }
  })

  it('每组合都有成员、成员是真神通、词条合法', () => {
    for (const c of SHENTAI_COMBOS) {
      expect(c.members.length, `${c.name} 无成员`).toBeGreaterThan(0)
      expect(Object.keys(c.mods).length, `${c.name} 无词条`).toBeGreaterThan(0)
      for (const m of c.members) {
        expect(shentongDef(m), `${c.name} 引了未知神通 ${m}`).toBeTruthy()
      }
      for (const [k, v] of Object.entries(c.mods)) {
        expect(ALLOWED[k], `${c.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${c.name} 的 ${k} 过大`).toBeLessThanOrEqual(capOf(k))
      }
    }
    // 组合成员不重复
    for (const c of SHENTAI_COMBOS) expect(new Set(c.members).size).toBe(c.members.length)
  })

  it('出处闸:区域阶越高可拾越多,最高阶可拾全部', () => {
    expect(shentongAtTier(1).length).toBeLessThan(SHENTONG.length)
    expect(shentongAtTier(MAX_MAJOR + 5).length).toBe(SHENTONG.length)
    let prev = 0
    for (let t = 1; t <= MAX_MAJOR + 5; t++) {
      const n = shentongAtTier(t).length
      expect(n).toBeGreaterThanOrEqual(prev)
      prev = n
    }
  })

  it('台位上限是个真数', () => {
    expect(SHENTAI_SLOT_MAX).toBeGreaterThan(0)
    expect(SHENTAI_SLOT_MAX).toBe(3)
  })
})

describe('神台:本体与升级', () => {
  it('本体词条 = base + perLevel × 级数,级数夹到 [0, maxLevel]', () => {
    const def = SHENTONG.find((s) => s.perLevel.attackPct)!   // 真言印:0.02 + 0.01/级
    const base = def.base.attackPct!
    const per = def.perLevel.attackPct!
    expect(shentongItemMods(def, 0).attackPct).toBeCloseTo(base, 10)
    expect(shentongItemMods(def, def.maxLevel).attackPct).toBeCloseTo(base + per * def.maxLevel, 10)
    // 超界夹住
    expect(shentongItemMods(def, 99).attackPct).toBeCloseTo(base + per * def.maxLevel, 10)
    expect(shentongItemMods(def, -3).attackPct).toBeCloseTo(base, 10)
  })

  it('canUpgradeShentong:到顶即否,未知 id 否', () => {
    const def = SHENTONG[0]
    expect(canUpgradeShentong(def.id, {})).toBe(true)
    expect(canUpgradeShentong(def.id, { [def.id]: def.maxLevel })).toBe(false)
    expect(canUpgradeShentong('st_nope', {})).toBe(false)
  })

  it('升级价:走灵石尺度,同门越升越贵且为正', () => {
    const def = SHENTONG[0]
    let prev = 0
    for (let lv = 0; lv < def.maxLevel; lv++) {
      const p = gnValue(shentongUpgradeCost(def, lv))
      expect(p).toBeGreaterThan(0)
      expect(p).toBeGreaterThan(prev)
      prev = p
    }
    // 超界的 fromLevel 夹到 maxLevel-1,不炸
    expect(gnValue(shentongUpgradeCost(def, 99))).toBeGreaterThan(0)
  })
})

describe('神台:组合', () => {
  it('凑齐成员才激活,缺一不给', () => {
    const combo = SHENTAI_COMBOS[0]     // 默科相生:真言印 + 静心咒
    expect(shentaiComboMods([])).toEqual({})
    expect(Object.keys(shentaiComboMods(combo.members.slice(0, 1))).length).toBe(0)
    const full = shentaiComboMods(combo.members) as Record<string, number>
    for (const [k, v] of Object.entries(combo.mods)) expect(full[k]).toBeCloseTo(v as number, 10)
  })

  it('多组可并存', () => {
    // sc_moke(zhenyan,jingxin) 与 sc_leimu(yulei,huanmu) 无交集 → 同台四人八词条
    const both = [...SHENTAI_COMBOS[0].members, ...SHENTAI_COMBOS[1].members]
    const mods = shentaiComboMods(both)
    expect(mods.attackPct).toBeCloseTo(SHENTAI_COMBOS[0].mods.attackPct as number, 10)
    expect(mods.critRate).toBeCloseTo(SHENTAI_COMBOS[1].mods.critRate as number, 10)
  })

  it('comboRows 反映达成情况', () => {
    const combo = SHENTAI_COMBOS[0]
    const rows = shentaiComboRows(combo.members)
    const row = rows.find((r) => r.id === combo.id)!
    expect(row.active).toBe(true)
    expect(shentaiComboRows([]).find((r) => r.id === combo.id)!.active).toBe(false)
  })
})

describe('神台:合计(唯一结算口径)', () => {
  it('只计台上:库中不计,未安台一分不给', () => {
    const id = SHENTONG[0].id
    expect(shentaiModsOf({ owned: [id], placed: [], levels: {} })).toEqual({})
    expect(Object.keys(shentaiModsOf({ owned: [id], placed: [id], levels: {} })).length).toBeGreaterThan(0)
  })

  it('本体 + 组合叠加:安台含组合成员后,组合词条也进', () => {
    const combo = SHENTAI_COMBOS[0]
    // 单安一门:只有本体,无组合
    const one = shentaiModsOf({ owned: combo.members, placed: [combo.members[0]], levels: {} })
    expect(one.attackPct ?? 0).toBeLessThan(
      (combo.mods.attackPct as number) + (shentongDef(combo.members[0])!.base.attackPct ?? 0)
    )
    // 安齐两人:组合档叠加
    const full = shentaiModsOf({ owned: combo.members, placed: combo.members, levels: {} })
    expect(full.attackPct ?? 0).toBeCloseTo(
      (shentongDef(combo.members[0])!.base.attackPct ?? 0) +
      (shentongDef(combo.members[1])!.base.attackPct ?? 0) +
      (combo.mods.attackPct as number), 10
    )
  })

  it('未知 id 不炸,级数缺失按 0 计', () => {
    expect(shentaiModsOf({ owned: ['st_nope'], placed: ['st_nope'], levels: {} })).toEqual({})
    const id = SHENTONG[0].id
    const noLevel = shentaiModsOf({ owned: [id], placed: [id], levels: {} })
    expect(noLevel.attackPct).toBeCloseTo(SHENTONG[0].base.attackPct as number, 10)
  })
})
