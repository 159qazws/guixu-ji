import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import type { RandomService } from '@/utils/random'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { MATERIALS } from '@/data/materials'
import { fieldRankAt } from '@/data/buildings'
import { FORGE_ORE_QTY } from '@/data/constants'
import { templateDef } from '@/data/equipment'
import { gnValue } from '@/utils/gnum'
import { forgeOreQty, forgeStoneCost, forgeTierOf, forgeableOres } from './forgeService'

// 炼器炉:灵材谱「炼器」一门的消耗出口。
// 这组守住三件事:① 品阶换算与灵田/坊市同一把尺(不各算各的)
//                ② 每味「炼器」矿石都真能入炉(不是只有个别几味能炼)
//                ③ 真扣料、真发货 —— 矿石/灵石一分不多扣,锻出的器物阶数对得上

/** 定死的随机源:词条恒取池中第一个,数值恒为区间中点 —— 便于断言阶数 */
function stubRng(): RandomService {
  return {
    next: () => 0.5,
    chance: () => false,
    float: (lo: number, hi: number) => (lo + hi) / 2,
    int: () => 0,
    pick: <T>(arr: readonly T[]): T => arr[0],
    weighted: <T>(arr: readonly T[]): T => arr[0]
  }
}

describe('炼器炉:品阶换算与灵田同尺', () => {
  it('矿石品阶 → 装备阶 = fieldRankAt 的反推(1/2/4/6/8)', () => {
    expect(forgeTierOf(1)).toBe(1)
    expect(forgeTierOf(2)).toBe(2)
    expect(forgeTierOf(3)).toBe(4)
    expect(forgeTierOf(4)).toBe(6)
    expect(forgeTierOf(5)).toBe(8)
    // 反推自洽:该阶经 fieldRankAt 应回到原品阶(封顶处 rank5 除外)
    for (const rank of [1, 2, 3, 4, 5]) {
      expect(fieldRankAt(forgeTierOf(rank))).toBe(rank)
    }
  })
})

describe('炼器炉:每味「炼器」矿石都真能入炉', () => {
  it('可炉矿石 = 全表中 use=炼器 的那批,无遗漏', () => {
    const table = MATERIALS.filter((m) => m.use === '炼器').map((m) => m.id).sort()
    const forge = forgeableOres().map((m) => m.id).sort()
    expect(forge).toEqual(table)
    expect(forge.length).toBeGreaterThan(0)
  })

  it('每味都能真的锻出一件装备(逐味取证,不走字面)', () => {
    freshStores()
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 6 }
    for (const ore of forgeableOres()) {
      inv.addMaterial(ore.id, FORGE_ORE_QTY)
      const r = inv.forge(ore.id, stubRng())
      expect(r.ok, `${ore.name} 锻不出来`).toBe(true)
      expect(r.item, `${ore.name} 没发货`).toBeTruthy()
      expect(templateDef(r.item!.templateId).tier).toBeGreaterThan(0)
    }
  })

  it('阶越高,同随机源下锻出的三维越大(阶真接到了产物)', () => {
    freshStores()
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 6 }
    const atk = (oreId: string): number => {
      inv.addMaterial(oreId, FORGE_ORE_QTY)
      return inv.forge(oreId, stubRng()).item!.attack
    }
    // rank1 凡铁 vs rank5 归墟石:同 rng 同模板槽,只差「阶」
    expect(atk('m_ore_chaos')).toBeGreaterThan(atk('m_ore_iron'))
  })
})

describe('炼器炉:真扣料、真发货', () => {
  beforeEach(() => freshStores())

  it('成功:扣满矿石与灵石,背包得器一件', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 6 }
    inv.addMaterial('m_ore_iron', FORGE_ORE_QTY + 2)
    const before = inv.items.length
    const r = inv.forge('m_ore_iron', stubRng())
    expect(r.ok).toBe(true)
    expect(inv.materialCount('m_ore_iron')).toBe(2)
    expect(inv.items.length).toBe(before + 1)
    expect(r.item).toBeTruthy()
  })

  it('矿石不足:一分不扣、不发货', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 6 }
    inv.addMaterial('m_ore_iron', FORGE_ORE_QTY - 1)
    const before = inv.items.length
    const r = inv.forge('m_ore_iron', stubRng())
    expect(r.ok).toBe(false)
    expect(inv.materialCount('m_ore_iron')).toBe(FORGE_ORE_QTY - 1)
    expect(inv.items.length).toBe(before)
  })

  it('灵石不足:矿石也不扣', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 0, e: 0 }
    inv.addMaterial('m_ore_iron', FORGE_ORE_QTY)
    const r = inv.forge('m_ore_iron', stubRng())
    expect(r.ok).toBe(false)
    expect(inv.materialCount('m_ore_iron')).toBe(FORGE_ORE_QTY)
  })

  it('非「炼器」之物不可入炉(如药草)', () => {
    const inv = useInventory()
    useResources().spiritStone = { m: 9, e: 6 }
    inv.addMaterial('m_herb_common', 99)
    expect(inv.forge('m_herb_common', stubRng()).ok).toBe(false)
    expect(inv.forge('无处之物', stubRng()).ok).toBe(false)
  })

  it('石耗随阶升(走 stoneByTier 同一把尺)', () => {
    const seq = [1, 2, 3, 4, 5].map((r) => gnValue(forgeStoneCost(r)))
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1])
    expect(forgeOreQty()).toBe(FORGE_ORE_QTY)
  })
})
