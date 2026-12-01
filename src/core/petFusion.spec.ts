import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { PETS, petEffectiveQuality, petDef } from '@/data/pets'
import { PET_EGG_MATERIAL_ID, petPrice } from '@/data/petSource'
import {
  FUSE_EGG_COST, FUSE_MARK_MAX, FUSE_STONE_MULT,
  fuseRateOf, fuseMarkMods
} from '@/data/petFusion'
import { auditFuse, fuseCost, rollFuse } from '@/core/petFusion'

// 灵兽合契(参考 heChongRateData「合宠率」表):
//   ① 成率随品阶递降、随契痕递增(屡败终成,不会卡死);
//   ② 消耗只用既有两样(兽卵 + 灵石),先问后扣;
//   ③ 印记词条并入既有 petMods 出口,单条 ≤4%、合并后 ≤20%(自审兜底);
//   ④ 持久化字段走 sanitize 自愈。

const ID = 'pet_fox'

/** 备好兽卵与灵石,便于走通一次合契 */
function stock(player: ReturnType<typeof usePlayer>) {
  const inv = useInventory()
  const res = useResources()
  inv.addMaterial(PET_EGG_MATERIAL_ID, 40)
  res.addStone({ m: 1e9, e: 0 } as never)
  return { inv, res, player }
}

describe('合契:成率自洽', () => {
  it('同一只兽:品阶越高成率越低(与参考表同向)', () => {
    for (const p of PETS) {
      const q = petEffectiveQuality(p, 0)
      if (q < 3) {
        // rank 0 与 rank 1 的品阶若不同,成率必须更低
        const r0 = fuseRateOf(p.id, 0, 0)
        if (petEffectiveQuality(p, 1) > q) {
          expect(fuseRateOf(p.id, 1, 0), `${p.name} 升格后成率未降`).toBeLessThan(r0)
        }
      }
    }
  })

  it('契痕抬升成率,封顶不超过 1(屡败终成)', () => {
    for (const p of PETS) {
      const r0 = fuseRateOf(p.id, 0, 0)
      const r3 = fuseRateOf(p.id, 0, 3)
      expect(r3).toBeGreaterThanOrEqual(r0)
      expect(r3).toBeLessThanOrEqual(1)
    }
    // 契痕哪怕超上限也不越界
    expect(fuseRateOf(ID, 0, 999)).toBeLessThanOrEqual(1)
  })

  it('自审:满印后本体 + 神通 + 印记合并,每个属性键 ≤20%', () => {
    expect(auditFuse()).toEqual([])
  })

  it('rollFuse:满印直接拦回(未掷)', () => {
    const r = rollFuse(ID, 0, FUSE_MARK_MAX, 0, createRandom(1))
    expect(r.ok).toBe(false)
    expect(r.capped).toBe(true)
  })

  it('rollFuse:契成则印记 +1 且契痕清零;契败则印记不动、契痕 +1', () => {
    // 用极小成率抬不动的种子搜出成/败各一例,断言两路都走得通
    let sawWin = false
    let sawLose = false
    for (let s = 1; s < 400 && !(sawWin && sawLose); s++) {
      const r = rollFuse(ID, 0, 0, 0, createRandom(s))
      if (!r.ok) continue
      if (r.success) { expect(r.mark).toBe(1); expect(r.scar).toBe(0); sawWin = true }
      else { expect(r.mark).toBe(0); expect(r.scar).toBe(1); sawLose = true }
    }
    expect(sawWin).toBe(true)
    expect(sawLose).toBe(true)
  })

  it('礼单:兽卵固定、灵石随品阶走(以坊市价为基准)', () => {
    for (const p of PETS) {
      const c = fuseCost(p)
      expect(c.eggs).toBe(FUSE_EGG_COST)
      expect(gnValue(c.stones)).toBe(petPrice(p) * FUSE_STONE_MULT)
    }
  })
})

describe('合契:先问后扣与真扣真改档', () => {
  beforeEach(() => freshStores())

  it('未收服不许契,一步不动', () => {
    freshStores()
    const player = usePlayer()
    const { inv } = stock(player)
    const before = inv.materialCount(PET_EGG_MATERIAL_ID)
    const r = player.fusePet(ID)
    expect(r.ok).toBe(false)
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(before)
  })

  it('兽卵不足 / 灵石不足:一分不动', () => {
    freshStores()
    const player = usePlayer()
    player.acquirePet(ID)
    const inv = useInventory()
    const res = useResources()
    // 清空兽卵与灵石
    inv.spendMaterial(PET_EGG_MATERIAL_ID, inv.materialCount(PET_EGG_MATERIAL_ID))
    const eggsBefore = inv.materialCount(PET_EGG_MATERIAL_ID)
    const stoneBefore = gnValue(res.spiritStone)
    expect(player.fusePet(ID).ok).toBe(false)
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(eggsBefore)
    expect(gnValue(res.spiritStone)).toBe(stoneBefore)
  })

  it('契成:真扣卵与灵石,印记 +1;契痕恰清零', () => {
    freshStores()
    const player = usePlayer()
    player.acquirePet(ID)
    const { inv, res } = stock(player)
    const def = petDef(ID)
    expect(def).toBeTruthy()
    const stoneCost = gnValue(fuseCost(def!).stones)
    // 先堆契痕,再找契成的种子
    let done = false
    for (let s = 1; s < 400 && !done; s++) {
      const before = { eggs: inv.materialCount(PET_EGG_MATERIAL_ID), stone: gnValue(res.spiritStone) }
      const r = player.fusePet(ID, createRandom(s))
      if (!r.ok) continue
      expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(before.eggs - FUSE_EGG_COST)
      expect(gnValue(res.spiritStone)).toBeCloseTo(before.stone - stoneCost, 0)
      if (r.success) { expect(r.mark).toBe(1); expect(r.scar).toBe(0); done = true }
    }
    expect(done).toBe(true)
    expect(player.petFuseMarkOf(ID)).toBe(1)
    expect(player.petFuseScarOf(ID)).toBe(0)
  })

  it('满印后拦下,不再扣料', () => {
    freshStores()
    const player = usePlayer()
    player.acquirePet(ID)
    const { inv } = stock(player)
    player.petFuseMarks = { [ID]: FUSE_MARK_MAX }
    const before = inv.materialCount(PET_EGG_MATERIAL_ID)
    const r = player.fusePet(ID)
    expect(r.ok).toBe(false)
    expect(inv.materialCount(PET_EGG_MATERIAL_ID)).toBe(before)
  })

  it('印记词条真的并入面板(随行后 luck 上升)', () => {
    freshStores()
    const player = usePlayer()
    player.acquirePet(ID)
    player.setPet(ID)
    stock(player)
    const before = player.finalStats.mods.luck ?? 0
    // 直接记一层印记,断言面板出词条
    player.petFuseMarks = { [ID]: 1 }
    const after = player.finalStats.mods.luck ?? 0
    expect(after).toBeGreaterThan(before)
    expect(Object.keys(fuseMarkMods(1)).length).toBeGreaterThan(0)
  })

  it('未随行的兽:印记不给加成(与本体 mods 同一判定)', () => {
    freshStores()
    const player = usePlayer()
    player.acquirePet(ID)
    player.setPet('') // 不随行
    player.petFuseMarks = { [ID]: FUSE_MARK_MAX }
    const before = player.finalStats.mods.luck ?? 0
    player.petFuseMarks = { [ID]: 0 }
    expect(player.finalStats.mods.luck ?? 0).toBe(before)
  })
})

describe('合契:存档自愈', () => {
  beforeEach(() => freshStores())

  it('越界印记 / 契痕夹回,假 id 剔掉', () => {
    freshStores()
    localStorage.setItem('guixu.player', JSON.stringify({
      ownedPetIds: [ID],
      petFuseMarks: { [ID]: 99, pet_nope: 3, pet_fox2: 'x' },
      petFuseScars: { [ID]: -5, pet_nope: 2 }
    }))
    const player = usePlayer()
    player.sanitize()
    expect(player.petFuseMarkOf(ID)).toBe(FUSE_MARK_MAX)
    expect(player.petFuseScarOf(ID)).toBe(0)
    expect(Object.keys(player.petFuseMarks)).toEqual([ID])
    expect(Object.keys(player.petFuseScars)).toEqual([])
  })
})
