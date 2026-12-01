import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { AFFIXES, affixDef } from '@/data/affixes'
import { SOUL_MARKS, soulMarkDef, soulMarkForAffixKey, sanitizeSoulMarkId } from '@/data/soulMarks'
import { soulAwakened, soulMarkModsOf, soulMarkOf, soulWashedCount } from '@/core/soulMark'
import { sealCapacity, washCost } from '@/core/inventoryServices'
import { equipmentMods } from '@/core/equipGen'
import { stoneByTier } from '@/core/formulas'
import { gnValue } from '@/utils/gnum'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'

// 魂印 · 洗炼锁定(2026-10):借鉴参考游戏「魂卡洗炼满觉醒魂印」的机制,
// 只提炼机制不搬数值。这里守三件事:纯函数派生口径、洗炼/锁定/觉醒流程、
// 以及「定义了就得有人能觉醒」的可达性审计。

let seq = 0
function make(over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  seq += 1
  return {
    uid: `w${seq}`, templateId: 'weapon_t5', qualityRank: 5,
    attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], createdAt: 0, ...over
  }
}

describe('魂印:数据完整与可达性', () => {
  it('每个魂印都有名字、说明与常驻加成', () => {
    expect(SOUL_MARKS.length).toBeGreaterThan(0)
    for (const m of SOUL_MARKS) {
      expect(m.name.length, `${m.id} 缺名`).toBeGreaterThan(0)
      expect(m.desc.length, `${m.id} 缺说明`).toBeGreaterThan(0)
      expect(Object.keys(m.mods).length, `${m.id} 无加成`).toBeGreaterThan(0)
    }
  })

  it('可达性审计:每个魂印都至少能由某个词条归口觉醒(无「定义了却没人能得到」的印)', () => {
    const reachable = new Set(AFFIXES.map((a) => soulMarkForAffixKey(a.key)))
    for (const m of SOUL_MARKS) {
      expect(reachable.has(m.id), `${m.name} 无任何词条可归口`).toBe(true)
    }
  })

  it('未知 id 不炸、自愈回落空串', () => {
    expect(soulMarkDef('sm_nope')).toBeUndefined()
    expect(sanitizeSoulMarkId('sm_nope')).toBe('')
    expect(sanitizeSoulMarkId(123)).toBe('')
  })
})

describe('魂印:纯函数派生', () => {
  it('有词条但未洗炼 → 未觉醒,无印', () => {
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }] })
    expect(soulAwakened(it)).toBe(false)
    expect(soulMarkOf(it)).toBeUndefined()
    expect(soulMarkModsOf(it)).toEqual({})
  })

  it('无词条 → 恒未觉醒(没有可洗之处)', () => {
    expect(soulAwakened(make({ affixes: [] }))).toBe(false)
  })

  it('全部词条各洗 ≥1 次 → 觉醒,印取「最稀有词条」(权重最低)的归口', () => {
    // a_atk 权重 60(攻系)、a_shield 权重 35(守御系):最稀有是 a_shield → 守御印
    const it = make({
      affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_shield', value: 0.1, roll: 0.5 }],
      washes: [1, 1]
    })
    expect(soulWashedCount(it)).toBe(2)
    expect(soulAwakened(it)).toBe(true)
    expect(soulMarkOf(it)).toBe(soulMarkForAffixKey(affixDef('a_shield').key))
    expect(Object.keys(soulMarkModsOf(it)).length).toBeGreaterThan(0)
  })

  it('只洗了一半 → 未觉醒', () => {
    const it = make({
      affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_shield', value: 0.1, roll: 0.5 }],
      washes: [3, 0]
    })
    expect(soulWashedCount(it)).toBe(1)
    expect(soulAwakened(it)).toBe(false)
  })

  it('魂印加成并入装备 mods 唯一出口', () => {
    const it = make({
      affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_hp', value: 0.1, roll: 0.5 }],
      washes: [1, 1]
    })
    const mark = soulMarkOf(it)!
    const mods = equipmentMods(it).mods
    for (const [k, v] of Object.entries(soulMarkDef(mark)!.mods)) {
      expect(mods[k] ?? 0, `魂印 ${mark} 的 ${k} 未并入装备出口`).toBeGreaterThanOrEqual(v)
    }
  })
})

describe('洗炼价目:锁定越多越贵(与 reforgeCost 同源)', () => {
  it('未锁定时与基础价一致;锁定每条按 REFORGE_SEAL_LOAD 加价', () => {
    const it = make()
    const base = gnValue(washCost(it, 0, stoneByTier))
    const one = gnValue(washCost(it, 1, stoneByTier))
    const two = gnValue(washCost(it, 2, stoneByTier))
    expect(base).toBeGreaterThan(0)
    expect(one).toBeGreaterThan(base)
    expect(two).toBeGreaterThan(one)
  })

  it('可锁定条数上限 = 词条数 − 1(至少留一条可洗)', () => {
    expect(sealCapacity(make({ affixes: [{ affixId: 'a_atk', value: 1, roll: 0.5 }] }))).toBe(0)
    expect(sealCapacity(make({
      affixes: [{ affixId: 'a_atk', value: 1, roll: 0.5 }, { affixId: 'a_def', value: 1, roll: 0.5 }, { affixId: 'a_hp', value: 1, roll: 0.5 }]
    }))).toBe(2)
  })
})

describe('洗炼 · 锁定 · 觉醒(store)', () => {
  beforeEach(() => freshStores())

  it('洗炼重掷该条、washes +1', () => {
    const inv = useInventory()
    useResources().spiritStone = { m: 9, e: 9 }
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    expect(inv.reforge(it.uid, 0, () => 0.09).ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.washes![0]).toBe(1)
  })

  it('锁定的词条不许洗,解锁后才能洗', () => {
    const inv = useInventory()
    useResources().spiritStone = { m: 9, e: 9 }
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    expect(inv.setAffixLock(it.uid, 0, true).ok).toBe(true)
    const r = inv.reforge(it.uid, 0, () => 0.09)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('锁定')
    expect(inv.setAffixLock(it.uid, 0, false).ok).toBe(true)
    expect(inv.reforge(it.uid, 0, () => 0.09).ok).toBe(true)
  })

  it('锁定条数不得超过 sealCapacity', () => {
    const inv = useInventory()
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    expect(inv.setAffixLock(it.uid, 0, true).ok).toBe(true)
    const r = inv.setAffixLock(it.uid, 1, true)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('最多锁')
  })

  it('全部词条通洗 → 觉醒并落盘魂印', () => {
    const inv = useInventory()
    useResources().spiritStone = { m: 9, e: 9 }
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_shield', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    expect(inv.reforge(it.uid, 0, () => 0.08).awakened).toBeFalsy()
    const r = inv.reforge(it.uid, 1, () => 0.08)
    expect(r.awakened).toBe(true)
    const cur = inv.items.find((x) => x.uid === it.uid)!
    expect(cur.soulMark).toBe(soulMarkOf(cur))
  })

  it('灵石不足则不洗、不动 washes、不扣钱', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 0, e: 0 }
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    expect(inv.reforge(it.uid, 0, () => 0.09).ok).toBe(false)
    expect(inv.items.find((x) => x.uid === it.uid)!.washes).toBeUndefined()
  })

  it('锁定越多,该次洗炼扣的灵石越多', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    const it = make({ affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }, { affixId: 'a_hp', value: 0.1, roll: 0.5 }] })
    inv.acquire(it)
    const before = gnValue(res.spiritStone)
    inv.reforge(it.uid, 0, () => 0.09)
    const spentNoLock = before - gnValue(res.spiritStone)
    inv.setAffixLock(it.uid, 1, true)
    const mid = gnValue(res.spiritStone)
    inv.reforge(it.uid, 2, () => 0.09)
    const spentWithLock = mid - gnValue(res.spiritStone)
    expect(spentWithLock).toBeGreaterThan(spentNoLock)
  })
})

describe('洗炼字段:存档自愈', () => {
  beforeEach(() => freshStores())

  it('锁定条数超上限被裁剪;washes 归整;魂印与归口不一致被清', () => {
    const inv = useInventory()
    const bad = make({
      affixes: [
        { affixId: 'a_atk', value: 0.1, roll: 0.5 },
        { affixId: 'a_def', value: 0.1, roll: 0.5 },
        { affixId: 'a_hp', value: 0.1, roll: 0.5 }
      ],
      // 三处非法:全锁(上限 2)、washes 里有坏值、魂印与归口不符
      affixLocks: [true, true, true],
      washes: [1, -3, 2],
      soulMark: 'sm_luck'
    })
    inv.acquire(bad)
    inv.sanitize()
    const cur = inv.items.find((x) => x.uid === bad.uid)!
    expect(cur.affixLocks!.filter(Boolean).length).toBeLessThanOrEqual(sealCapacity(cur))
    expect(cur.washes!.every((n) => Number.isFinite(n) && n >= 0)).toBe(true)
    // washes=[1,0,2] 未「通洗」(第 2 条为 0)→ 不该有魂印;且原 sm_luck 归口也不符
    expect(cur.soulMark).toBeUndefined()
  })

  it('数组长度与词条不齐 → 一律按词条重排,不崩档', () => {
    const inv = useInventory()
    const it = make({
      affixes: [{ affixId: 'a_atk', value: 0.1, roll: 0.5 }, { affixId: 'a_def', value: 0.1, roll: 0.5 }],
      affixLocks: [true], washes: [1, 1, 1]
    })
    inv.acquire(it)
    inv.sanitize()
    const cur = inv.items.find((x) => x.uid === it.uid)!
    expect(cur.affixLocks!.length).toBe(cur.affixes.length)
    expect(cur.washes!.length).toBe(cur.affixes.length)
  })
})
