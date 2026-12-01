import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import {
  useInventory, heirloomCap, HEIRLOOM_CAP_MAX, canBeSealed, sealCostOf
} from '@/stores/inventory'
import { stoneByTier } from './formulas'
import { SET_BONUSES } from '@/data/setBonuses'
import { gn, gnValue } from '@/utils/gnum'
import { prepareReincarnation, confirmReincarnation } from './reincarnation'
import type { EquipmentInstance, EquipSlot } from '@/types'

let seq = 0
function gear(slot: EquipSlot, rank = 5, extra: Partial<EquipmentInstance> = {}): EquipmentInstance {
  return {
    uid: `t_${seq++}`, templateId: `${slot}_t5`, qualityRank: rank,
    attack: 10, defense: 10, maxHp: 100, speed: 0, affixes: [], createdAt: 0,
    ...extra
  }
}
/** 高阶器件(tier 12):封印费贵到故意付不起 */
function priceyGear(slot: EquipSlot): EquipmentInstance {
  return { ...gear(slot), templateId: `${slot}_t12` }
}

describe('封器入道:容量/资格/费用', () => {
  beforeEach(() => freshStores())

  it('传世容量:基础 2,转世 2 次 +1、4 次再 +1,封顶 4', () => {
    expect(heirloomCap(0)).toBe(2)
    expect(heirloomCap(1)).toBe(2)
    expect(heirloomCap(2)).toBe(3)
    expect(heirloomCap(3)).toBe(3)
    expect(heirloomCap(4)).toBe(4)
    expect(heirloomCap(99)).toBe(HEIRLOOM_CAP_MAX)
  })

  it('资格门槛:rank4(极品)+ 或带套装印记;费用随阶 stoneByTier(tier,200)', () => {
    expect(canBeSealed(gear('robe', 3))).toBe(false)
    expect(canBeSealed(gear('robe', 4))).toBe(true)
    expect(canBeSealed(gear('robe', 5))).toBe(true)
    expect(canBeSealed(gear('robe', 3, { setId: 'set_1_guard' }))).toBe(true)
    const g = gear('hat', 5)
    expect(gnValue(sealCostOf(g))).toBe(gnValue(stoneByTier(5, 200)))
    expect(gnValue(sealCostOf(priceyGear('hat')))).toBeGreaterThan(gnValue(sealCostOf(g)))
  })

  it('封印可取消;容量在封印动作处拦截(count=0 只能封 2 件)', () => {
    const inv = useInventory()
    const a = gear('robe'), b = gear('hat'), c = gear('boots')
    inv.items.push(a, b, c)
    expect(inv.setSealed(a.uid, true, 0).ok).toBe(true)
    expect(inv.setSealed(b.uid, true, 0).ok).toBe(true)
    const fail = inv.setSealed(c.uid, true, 0)
    expect(fail.ok).toBe(false)
    expect(fail.reason).toContain('传世位')
    // 取消一件后名额回来
    expect(inv.setSealed(a.uid, false, 0).ok).toBe(true)
    expect(inv.setSealed(c.uid, true, 0).ok).toBe(true)
    // 低品连封都不让封
    const d = gear('ring', 4)
    inv.items.push(d)
    expect(inv.setSealed(d.uid, true, 0).ok).toBe(false)
    // 传世库里的件不是 items,setSealed 找不到
    expect(inv.setSealed('not-here', true, 0).ok).toBe(false)
  })
})

describe('封器入道:转世结算', () => {
  beforeEach(() => freshStores())

  it('封印件转入 heirlooms(保留 sealed 标记),其余外物照旧清空,费用实扣', () => {
    const inv = useInventory()
    const res = useResources()
    const sealedOne = gear('robe', 5)
    const loose = gear('weapon', 5)
    inv.items.push(sealedOne, loose)
    inv.equipped.robe = sealedOne.uid // 穿着也能封走
    inv.addPill('p_juqi', 2)
    inv.addMaterial('herb', 3)
    inv.setSealed(sealedOne.uid, true)
    res.spiritStone = gn(1e9)

    const fee = gnValue(sealCostOf(sealedOne))
    const before = gnValue(res.spiritStone)
    const report = inv.resetForRebirth(0)

    expect(report.admitted.map((i) => i.uid)).toEqual([sealedOne.uid])
    expect(report.dropped).toEqual([])
    expect(gnValue(report.cost)).toBe(fee)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - fee, 6)
    expect(inv.heirlooms).toHaveLength(1)
    expect(inv.heirlooms[0].sealed).toBe(true)
    expect(inv.heirlooms[0].uid).toBe(sealedOne.uid)
    // 既有转世断言:items/equipped/pills/materials 全清
    expect(inv.items).toEqual([])
    expect(inv.equipped).toEqual({})
    expect(Object.keys(inv.pills)).toHaveLength(0)
    expect(Object.keys(inv.materials)).toHaveLength(0)
  })

  it('钱不够的件不带走不收费,且不连累更便宜的后续件', () => {
    const inv = useInventory()
    const res = useResources()
    const expensive = priceyGear('robe')
    const cheap = gear('hat', 5)
    inv.items.push(expensive, cheap)
    inv.setSealed(expensive.uid, true)
    inv.setSealed(cheap.uid, true)
    // 只给得起 tier5 那件的钱(tier12 费用远超)
    res.spiritStone = sealCostOf(cheap)

    const report = inv.resetForRebirth(0)
    expect(report.admitted.map((i) => i.uid)).toEqual([cheap.uid])
    expect(report.dropped.map((d) => d.item.uid)).toEqual([expensive.uid])
    expect(report.dropped[0].reason).toContain('灵石')
    expect(gnValue(report.cost)).toBe(gnValue(sealCostOf(cheap)))
    expect(gnValue(res.spiritStone)).toBe(0)
  })

  it('上限裁剪:超出传世位的封印件留下(不收费),并报「传世位已满」', () => {
    const inv = useInventory()
    const res = useResources()
    const trio = [gear('robe'), gear('hat'), gear('boots')]
    inv.items.push(...trio)
    // 不传 count:跳过动作期容量,逼结算期裁剪
    for (const t of trio) inv.setSealed(t.uid, true)
    res.spiritStone = gn(1e9)

    const report = inv.resetForRebirth(0)
    expect(report.admitted).toHaveLength(2)
    expect(report.dropped).toHaveLength(1)
    expect(report.dropped[0].reason).toContain('传世位')
    expect(inv.heirlooms).toHaveLength(2)
    // 裁掉的那件没收费
    const admittedFee = report.admitted.reduce((n, i) => n + gnValue(sealCostOf(i)), 0)
    expect(gnValue(report.cost)).toBe(admittedFee)
  })

  it('取消封印 = 散件:转世时散去、不进传世库、不收费', () => {
    const inv = useInventory()
    const res = useResources()
    const a = gear('robe')
    inv.items.push(a)
    inv.setSealed(a.uid, true)
    inv.setSealed(a.uid, false)
    res.spiritStone = gn(1e9)
    const before = gnValue(res.spiritStone)

    const report = inv.resetForRebirth(0)
    expect(report.admitted).toEqual([])
    expect(inv.heirlooms).toEqual([])
    expect(gnValue(res.spiritStone)).toBe(before)
  })

  it('封印件不可被手滑销毁(先解封才拆)', () => {
    const inv = useInventory()
    const a = gear('robe')
    inv.items.push(a)
    inv.setSealed(a.uid, true)
    expect(inv.salvage(a.uid).dust).toBe(0)
    expect(inv.items.some((i) => i.uid === a.uid)).toBe(true)
    inv.setSealed(a.uid, false)
    expect(inv.salvage(a.uid).dust).toBeGreaterThan(0)
    expect(inv.items.some((i) => i.uid === a.uid)).toBe(false)
  })

  it('heirlooms 跨两次转世仍在;取回进背包并清封印;取回后才能再封', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = gn(1e12)

    // 第一世:封 a 转世(count 0 → cap 2)
    const a = gear('robe')
    inv.items.push(a)
    inv.setSealed(a.uid, true)
    inv.resetForRebirth(0)
    expect(inv.heirlooms.map((h) => h.uid)).toEqual([a.uid])

    // 第二世:新封 b 再转世(count 1 → cap 仍 2),a 必须还在
    const b = gear('hat')
    inv.items.push(b)
    inv.setSealed(b.uid, true, 1)
    inv.resetForRebirth(1)
    expect(inv.heirlooms.map((h) => h.uid).sort()).toEqual([a.uid, b.uid].sort())

    // 未取回的传世件不能再封(不在 items)
    expect(inv.setSealed(a.uid, true, 1).ok).toBe(false)

    // 取回 a:进背包、清封印、库中移除,取回不扣费
    const stoneBefore = gnValue(res.spiritStone)
    const r = inv.retrieveHeirloom(a.uid)
    expect(r.ok).toBe(true)
    const back = inv.items.find((i) => i.uid === a.uid)!
    expect(back).toBeTruthy()
    expect(back.sealed).toBe(false)
    expect(inv.heirlooms.some((h) => h.uid === a.uid)).toBe(false)
    expect(gnValue(res.spiritStone)).toBe(stoneBefore)

    // 取回后可再次封印
    expect(inv.setSealed(a.uid, true, 1).ok).toBe(true)
  })

  it('行囊满时取回被拒(传世件不会被超容回收)', () => {
    const inv = useInventory()
    const res = useResources()
    const a = gear('robe')
    inv.items.push(a)
    inv.setSealed(a.uid, true)
    res.spiritStone = gn(1e9)
    inv.resetForRebirth(0)
    expect(inv.heirlooms).toHaveLength(1)
    // 塞满行囊(直接构造到 ITEM_CAP)
    inv.items = Array.from({ length: inv.ITEM_CAP }, (_, i) => gear('ring', 3, { uid: `full_${i}` }))
    expect(inv.retrieveHeirloom(a.uid).ok).toBe(false)
    expect(inv.heirlooms).toHaveLength(1)
  })
})

describe('封器入道:转世确认链路与坏档自愈', () => {
  beforeEach(() => freshStores())

  it('confirmReincarnation 全程:封印件随魂转世,外物清零断言不破', () => {
    const player = usePlayer()
    const res = useResources()
    const inv = useInventory()
    useGame().startNow(0)
    player.major = 3; player.sub = 5

    const a = gear('robe', 5)
    inv.items.push(a)
    inv.setSealed(a.uid, true)
    res.spiritStone = gn(1e9)

    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id)).toBe(true)
    expect(inv.items).toEqual([])
    expect(inv.heirlooms.map((h) => h.uid)).toEqual([a.uid])
    expect(player.reincarnation.count).toBe(1)
    expect(gnValue(res.spiritStone)).toBe(0) // 费扣完后余钱照旧清零
  })

  it('老档无 heirlooms 不炸;sanitize 只留合法传世结构,坏印记被剥离,硬上限裁剪', () => {
    const inv = useInventory()
    expect(inv.heirlooms).toEqual([])
    expect(() => inv.sanitize()).not.toThrow()

    const goodSealed = { ...gear('robe', 6), sealed: true }
    const looseSealFlag = { ...gear('hat', 6), sealed: true, setId: 'set_nope' }
    const noSealFlag = gear('boots', 6) // 结构合法但没 sealed:不属传世态
    const many = Array.from({ length: 5 }, (_, i) => ({ ...gear('jade', 5, { uid: `m_${i}` }), sealed: true }))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    inv.heirlooms = [goodSealed, { junk: 1 }, 'x', null, noSealFlag, looseSealFlag, ...many] as any
    inv.sanitize()

    // goodSealed + looseSealFlag(坏 setId 被剥离但器件合法且 sealed) + 5 件 = 7,裁到 4
    expect(inv.heirlooms.length).toBeLessThanOrEqual(HEIRLOOM_CAP_MAX)
    expect(inv.heirlooms.every((h) => h.sealed === true)).toBe(true)
    expect(inv.heirlooms.some((h) => h.uid === goodSealed.uid)).toBe(true)
    // 无封印标记的合法件不冒充传世
    expect(inv.heirlooms.some((h) => h.uid === noSealFlag.uid)).toBe(false)
    // 坏套装印记被剥离而非删件
    const healed = inv.heirlooms.find((h) => h.uid === looseSealFlag.uid)
    if (healed) expect(healed.setId).toBeUndefined()

    // 背包器件的坏 setId 同样自愈,器件本身保留
    const badMark = gear('ring', 5, { setId: 'set_ghost' })
    inv.items = [badMark]
    inv.sanitize()
    expect(inv.items.some((i) => i.uid === badMark.uid)).toBe(true)
    expect(inv.items.find((i) => i.uid === badMark.uid)!.setId).toBeUndefined()
  })
})

describe('套装并入装备 mods 唯一出口(inventory.equipMods)', () => {
  beforeEach(() => freshStores())

  it('穿齐某境界套装两件/四件,equipMods 才给对应档;脱下即撤', () => {
    const inv = useInventory()
    const def = SET_BONUSES[0]
    const robe = gear('robe', 5, { setId: def.id })
    const hat = gear('hat', 5, { setId: def.id })
    inv.items.push(robe, hat)
    inv.equipped.robe = robe.uid
    // 1 件:无档
    for (const k of Object.keys(def.tiers[0].mods)) expect(inv.equipMods[k]).toBeUndefined()
    inv.equipped.hat = hat.uid
    // 2 件:第一档
    for (const [k, v] of Object.entries(def.tiers[0].mods)) expect(inv.equipMods[k]).toBeCloseTo(v!, 6)

    const boots = gear('boots', 5, { setId: def.id })
    const jade = gear('jade', 5, { setId: def.id })
    inv.items.push(boots, jade)
    inv.equipped.boots = boots.uid
    inv.equipped.jade = jade.uid
    // 4 件:前两档叠加
    const want: Record<string, number> = {}
    for (const tier of def.tiers.slice(0, 2)) {
      for (const [k, v] of Object.entries(tier.mods)) want[k] = (want[k] ?? 0) + (v ?? 0)
    }
    for (const [k, v] of Object.entries(want)) expect(inv.equipMods[k]).toBeCloseTo(v, 6)

    // 脱一件 → 3 件:第二档撤,第一档仍在
    inv.unequip('hat')
    for (const k of Object.keys(def.tiers[1].mods)) {
      if (!(k in def.tiers[0].mods)) expect(inv.equipMods[k]).toBeUndefined()
    }
    for (const [k, v] of Object.entries(def.tiers[0].mods)) expect(inv.equipMods[k]).toBeCloseTo(v!, 6)
    // 再脱到 0 件:第一档也撤
    inv.unequip('robe')
    inv.unequip('boots')
    inv.unequip('jade')
    for (const k of Object.keys(def.tiers[0].mods)) expect(inv.equipMods[k]).toBeUndefined()
  })

  it('传世库里的套装件不计数(未穿戴)', () => {
    const inv = useInventory()
    const res = useResources()
    const robe = gear('robe', 5, { setId: 'set_tingchao', sealed: true })
    const hat = gear('hat', 5, { setId: 'set_tingchao', sealed: true })
    inv.items.push(robe, hat)
    inv.setSealed(robe.uid, true)
    inv.setSealed(hat.uid, true)
    res.spiritStone = gn(1e9)
    inv.resetForRebirth(0)
    expect(inv.heirlooms).toHaveLength(2)
    expect(inv.equipMods.hpPct).toBeUndefined()
  })
})
