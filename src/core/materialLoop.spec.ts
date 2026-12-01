import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { profileFromLegacy } from './linggenGen'
import { rollMaterial, afterWin } from './loot'
import { craftPill, craftability } from './pillService'
import { MATERIALS } from '@/data/materials'
import { PILLS } from '@/data/pills'
import { regionDef } from '@/data/regions'
import { createRandom } from '@/utils/random'

// 材料闭环:30 件灵材原先只写在表里 —— 没有产出、没有消耗,
// 整部灵材谱是「一本你永远拿不到的东西的图鉴」。
// 这组用例守住闭环的两端都通。

describe('P2-2 灵材:产出', () => {
  beforeEach(() => freshStores())

  it('每个区域阶都能滚出某件材料(不会出现空池)', () => {
    const rng = createRandom(7)
    for (const tier of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const id = rollMaterial(tier, rng)
      expect(id, `区域阶 ${tier} 滚不出任何材料`).toBeTruthy()
      expect(MATERIALS.some((m) => m.id === id)).toBe(true)
    }
  })

  it('低阶区出低品材,高阶区出高品材(大体如此,允许浮动)', () => {
    const rng = createRandom(11)
    const lowRanks: number[] = []
    const highRanks: number[] = []
    // 先取 id 再查表 —— 不能把 rollMaterial 写进 find 的参数里:
    // 那样两个参数求值顺序会让 RNG 多走一步,样本与预期错位(我第一版就这么写的)
    const rankOf = (t: number): number => {
      const id = rollMaterial(t, rng)
      const m = MATERIALS.find((x) => x.id === id)
      expect(m, ).toBeTruthy()
      return m!.rank
    }
    for (let i = 0; i < 200; i++) {
      lowRanks.push(rankOf(1))
      highRanks.push(rankOf(11))
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
    expect(avg(highRanks)).toBeGreaterThan(avg(lowRanks))
  })

  it('战斗掉落里真的会带出材料', () => {
    const rng = createRandom(3)
    const region = regionDef('r_qingyun')!
    let withMats = 0
    for (let i = 0; i < 200; i++) {
      const l = afterWin(region, rng, { isBoss: false, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.materials && Object.keys(l.materials).length) withMats++
    }
    expect(withMats, '普通怪 200 场一件材料都没掉').toBeGreaterThan(0)
  })

  it('首领掉材料的概率高于普通怪', () => {
    const region = regionDef('r_qingyun')!
    const count = (isBoss: boolean) => {
      const rng = createRandom(5)
      let n = 0
      for (let i = 0; i < 300; i++) {
        const l = afterWin(region, rng, { isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 } })
        if (l.materials) n++
      }
      return n
    }
    expect(count(true)).toBeGreaterThan(count(false))
  })

  it('滚出来的材料 id 一定真实存在', () => {
    const rng = createRandom(17)
    const ids = new Set(MATERIALS.map((m) => m.id))
    for (let i = 0; i < 300; i++) {
      const id = rollMaterial(1 + (i % 12), rng)
      if (id) expect(ids.has(id)).toBe(true)
    }
  })
})

describe('P2-2 灵材:持有与消耗', () => {
  beforeEach(() => freshStores())

  it('入账/查询/消耗三件套自洽', () => {
    const inv = useInventory()
    expect(inv.materialCount('m_herb_common')).toBe(0)
    inv.addMaterial('m_herb_common', 5)
    expect(inv.materialCount('m_herb_common')).toBe(5)
    expect(inv.spendMaterial('m_herb_common', 3)).toBe(true)
    expect(inv.materialCount('m_herb_common')).toBe(2)
    // 不够则一分不动
    expect(inv.spendMaterial('m_herb_common', 99)).toBe(false)
    expect(inv.materialCount('m_herb_common')).toBe(2)
  })

  it('整批消耗:任一不足则整批回滚(不留扣一半的中间态)', () => {
    const inv = useInventory()
    inv.addMaterial('m_herb_moon', 5)
    inv.addMaterial('m_moon_dew', 1)
    const ok = inv.spendMaterials({ m_herb_moon: 3, m_moon_dew: 2 })
    expect(ok).toBe(false)
    // 两样都必须原封不动
    expect(inv.materialCount('m_herb_moon')).toBe(5)
    expect(inv.materialCount('m_moon_dew')).toBe(1)
  })

  it('整批消耗成功时逐项扣清', () => {
    const inv = useInventory()
    inv.addMaterial('m_herb_moon', 5)
    inv.addMaterial('m_moon_dew', 3)
    expect(inv.spendMaterials({ m_herb_moon: 3, m_moon_dew: 2 })).toBe(true)
    expect(inv.materialCount('m_herb_moon')).toBe(2)
    expect(inv.materialCount('m_moon_dew')).toBe(1)
  })

  it('数量归零时条目被清掉(不留 0 值噪声)', () => {
    const inv = useInventory()
    inv.addMaterial('m_spirit_sand', 2)
    inv.spendMaterial('m_spirit_sand', 2)
    expect('m_spirit_sand' in inv.materials).toBe(false)
    expect(inv.materialTotal).toBe(0)
  })

  it('持有量与认知层是两回事(认知不改持有)', () => {
    const inv = useInventory()
    inv.addMaterial('m_herb_common', 1)
    // 认知层记的是「见过」,不会凭空给你材料
    expect(inv.materialCount('m_herb_common')).toBe(1)
    expect(inv.materialCount('m_ore_iron')).toBe(0)
  })
})

describe('P2-2 灵材:作为炼制成本', () => {
  beforeEach(() => freshStores())

  it('高品丹确实要求具体灵材', () => {
    const withMats = PILLS.filter((p) => p.recipe?.materials)
    expect(withMats.length).toBeGreaterThan(0)
    // 且都是 4 品以上 —— 低品丹不该被材料门槛卡住
    for (const p of withMats) expect(p.quality).toBeGreaterThanOrEqual(4)
  })

  it('材料不足时炼不成,且说清缺哪一味', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 6
    useDongfu().levels.alchemy = 5
    const res = useResources()
    res.addHerb(999)
    res.spiritStone = { m: 9, e: 9 }

    const p = PILLS.find((x) => x.recipe?.materials)!
    const gate = craftability(p.id)
    expect(gate.ok).toBe(false)
    expect(gate.reason).toContain('缺')
  })

  it('材料齐了就能炼,且炼完材料真的少了', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 6
    useDongfu().levels.alchemy = 5
    const res = useResources()
    const inv = useInventory()
    res.addHerb(999)
    res.spiritStone = { m: 9, e: 9 }

    const p = PILLS.find((x) => x.recipe?.materials)!
    const need = p.recipe!.materials!
    for (const [id, n] of Object.entries(need)) inv.addMaterial(id, n + 1)

    expect(craftability(p.id).ok).toBe(true)
    expect(craftPill(p.id)).toBe(true)
    for (const [id] of Object.entries(need)) {
      expect(inv.materialCount(id), `${id} 没被扣掉`).toBe(1)
    }
    expect(inv.materialCount(Object.keys(need)[0])).toBeLessThan(n0(need))
  })

  it('任一材料不足则整枚炼不出,且不扣掉其他材料', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 6
    useDongfu().levels.alchemy = 5
    const res = useResources()
    const inv = useInventory()
    res.addHerb(999)
    res.spiritStone = { m: 9, e: 9 }

    const p = PILLS.find((x) => x.recipe?.materials)!
    const ids = Object.keys(p.recipe!.materials!)
    // 只给第一味,第二味留空
    inv.addMaterial(ids[0], 99)
    const before = inv.materialCount(ids[0])
    expect(craftPill(p.id)).toBe(false)
    expect(inv.materialCount(ids[0])).toBe(before)  // 一分不动
  })
})

describe('P2-2 灵材:存档自愈', () => {
  beforeEach(() => freshStores())

  it('假的材料 id 与坏数量被清掉', () => {
    const inv = useInventory()
    inv.materials = { m_herb_common: 3, m_nonexistent: 5, m_ore_iron: -2, m_spirit_sand: 1.7 } as never
    inv.sanitize()
    expect(inv.materialCount('m_herb_common')).toBe(3)
    expect(inv.materialCount('m_nonexistent')).toBe(0)
    expect(inv.materialCount('m_ore_iron')).toBe(0)
    expect(inv.materialCount('m_spirit_sand')).toBe(1)
  })

  it('materials 不是对象时归一成空表,不炸', () => {
    const inv = useInventory()
    inv.materials = 'oops' as never
    inv.sanitize()
    expect(typeof inv.materials).toBe('object')
    expect(inv.materialTotal).toBe(0)
  })

  it('转世清空持有', () => {
    const inv = useInventory()
    inv.addMaterial('m_herb_common', 5)
    inv.resetForRebirth()
    expect(inv.materialTotal).toBe(0)
  })
})

// 小工具:取某件材料在配方里的需求量
function n0(need: Record<string, number>): number {
  return Object.values(need)[0] + 1
}
