import { beforeEach, describe, expect, it } from 'vitest'
import type { EquipmentInstance } from '@/types'
import { freshStores } from '@/utils/test-setup'
import type { RandomService } from '@/utils/random'
import { DRILL_ORE_ID, holesOf, maxHoles, socketsOf } from './gems'
import { useInventory } from '@/stores/inventory'

// 打孔与镶嵌(需求 §5):所有品质、所有境界的装备均可打孔;打孔有成功率、可失败;
// 孔上限按品质 1/2/3/4/5;镶嵌即时附加固定属性,支持拆卸与替换。
// 纯函数层由 core/gems.spec 覆盖,这里守 store 的账本与原子性。

let seq = 0
function make(qualityRank: number, over: Partial<EquipmentInstance> = {}): EquipmentInstance {
  seq += 1
  return {
    uid: `ds${seq}`, templateId: 'weapon_t1', qualityRank,
    attack: 10, defense: 10, maxHp: 100, speed: 0, affixes: [], createdAt: 0, tier: 1, ...over
  }
}

/** 定死随机源:next() 恒返回给定值 —— 打孔判定只读它 */
function rngWith(next: number): RandomService {
  return {
    next: () => next,
    chance: () => false,
    float: (lo: number, hi: number) => (lo + hi) / 2,
    int: () => 0,
    pick: <T>(arr: readonly T[]): T => arr[0],
    weighted: <T>(arr: readonly T[]): T => arr[0]
  }
}

describe('打孔:成功率与矿石账本', () => {
  beforeEach(() => freshStores())

  it('成功增一孔并落空孔;失败矿石照扣、孔不增', () => {
    const inv = useInventory()
    const it = make(3)
    inv.acquire(it)
    inv.addMaterial(DRILL_ORE_ID, 20)

    expect(inv.drill(it.uid, rngWith(0)).ok).toBe(true) // 0 < 0.6 → 成功
    const after = inv.items.find((x) => x.uid === it.uid)!
    expect(holesOf(after)).toBe(1)
    expect(socketsOf(after)).toEqual([null]) // 打出来的是空孔

    const oreBefore = inv.materialCount(DRILL_ORE_ID)
    expect(inv.drill(it.uid, rngWith(1)).ok).toBe(false) // 1 >= 0.6 → 失败
    const failed = inv.items.find((x) => x.uid === it.uid)!
    expect(holesOf(failed)).toBe(1)
    expect(inv.materialCount(DRILL_ORE_ID)).toBeLessThan(oreBefore) // 材料照扣
  })

  it('矿石不足拒绝;不存在的器件拒绝', () => {
    const inv = useInventory()
    const it = make(3)
    inv.acquire(it)
    expect(inv.drill(it.uid, rngWith(0)).ok).toBe(false)
    expect(inv.drill('nope', rngWith(0)).ok).toBe(false)
  })

  it('孔上限按品质 1/2/3/4/5;打满后拒绝', () => {
    const inv = useInventory()
    inv.addMaterial(DRILL_ORE_ID, 999)
    for (let rank = 1; rank <= 5; rank++) {
      const it = make(rank, { holes: maxHoles(rank), sockets: Array.from({ length: maxHoles(rank) }, () => null) })
      inv.acquire(it)
      const r = inv.drill(it.uid, rngWith(0))
      expect(r.ok, `rank${rank} 已达上限仍可打孔`).toBe(false)
      expect(r.reason).toContain('打满')
    }
  })
})

describe('镶嵌:即时生效与替换', () => {
  beforeEach(() => freshStores())

  it('镶嵌扣石、宝石即刻附属性;拆卸免费返还后可换另一颗', () => {
    const inv = useInventory()
    const it = make(3, { holes: 1, sockets: [null] })
    inv.acquire(it)
    inv.addGem('gem_atk_lvl1', 1)
    inv.addGem('gem_hp_lvl1', 1)

    expect(inv.socketInto(it.uid, 0, 'gem_atk_lvl1').ok).toBe(true)
    expect(inv.gemCount('gem_atk_lvl1')).toBe(0)
    expect(inv.items.find((x) => x.uid === it.uid)!.sockets![0]).toBe('gem_atk_lvl1')

    // 拆卸:石原样返还、孔回落空(孔数不减)
    const out = inv.unsocketFrom(it.uid, 0)
    expect(out.ok).toBe(true)
    expect(inv.gemCount('gem_atk_lvl1')).toBe(1)
    const after = inv.items.find((x) => x.uid === it.uid)!
    expect(after.sockets![0]).toBeNull()
    expect(holesOf(after)).toBe(1)

    // 替换:同一孔改嵌另一颗
    expect(inv.socketInto(it.uid, 0, 'gem_hp_lvl1').ok).toBe(true)
    expect(inv.items.find((x) => x.uid === it.uid)!.sockets![0]).toBe('gem_hp_lvl1')
  })

  it('未打孔的装备无处可嵌(越界孔位拒绝)', () => {
    const inv = useInventory()
    const it = make(3) // 无 holes
    inv.acquire(it)
    inv.addGem('gem_atk_lvl1', 1)
    expect(inv.socketInto(it.uid, 0, 'gem_atk_lvl1').ok).toBe(false)
    expect(inv.gemCount('gem_atk_lvl1')).toBe(1) // 未扣
  })
})
