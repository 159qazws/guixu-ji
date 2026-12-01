import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useInventory } from '@/stores/inventory'
import { generateEquipment, equipmentMods } from './equipGen'
import {
  socketCapacity, socketsOf, gemModsOf, canSocket, combineCheck, gemTowerReward
} from './gems'
import { afterWin, XISUI_DAN_ID } from './loot'
import {
  GEM_BASE_VALUE, GEM_GROWTH, GEM_SPEED_BASE, GEM_MAX_LEVEL, GEM_DRILL_DAILY_LIMIT,
  gemDef, gemValue, makeGemId, parseGemId
} from '@/data/gems'
import { createRandom } from '@/utils/random'
import { regionDef } from '@/data/regions'
import type { EquipmentInstance } from '@/types'

function makeRank(rank: number, seed = 1): EquipmentInstance {
  return generateEquipment(5, createRandom(seed), rank)
}

describe('宝石 · 数值与 id', () => {
  it('比例石 lvl1=0.015、每级×1.6,lvl5≈0.099;疾风石为整数身法', () => {
    const atk = gemDef('gem_atk')!
    const spd = gemDef('gem_spd')!
    expect(gemValue(atk, 1)).toBeCloseTo(GEM_BASE_VALUE, 6)
    for (let lvl = 2; lvl <= GEM_MAX_LEVEL; lvl++) {
      expect(gemValue(atk, lvl)).toBeCloseTo(
        Number((GEM_BASE_VALUE * GEM_GROWTH ** (lvl - 1)).toFixed(3)), 6)
    }
    expect(gemValue(atk, 5)).toBeGreaterThan(0.09)
    expect(gemValue(atk, 5)).toBeLessThan(0.1)
    expect(gemValue(spd, 1)).toBe(GEM_SPEED_BASE)
    expect(Number.isInteger(gemValue(spd, 5))).toBe(true)
  })

  it('parseGemId 白名单:品种与等级缺一不认', () => {
    expect(parseGemId('gem_atk_lvl3')).toEqual({ defId: 'gem_atk', level: 3 })
    expect(parseGemId('gem_atk_lvl0')).toBeNull()
    expect(parseGemId('gem_atk_lvl6')).toBeNull()
    expect(parseGemId('gem_nope_lvl1')).toBeNull()
    expect(parseGemId('evil')).toBeNull()
    expect(parseGemId(null)).toBeNull()
    expect(makeGemId('gem_hp', 2)).toBe('gem_hp_lvl2')
  })
})

describe('孔上限按品质(手动打孔)', () => {
  // 本组既有纯函数用例、也有走 store 自愈的用例 —— 统一激活 pinia,
  // 否则调用 useInventory() 的用例会在无 active pinia 时抛错。
  beforeEach(() => freshStores())

  it('rank1~5 孔上限 = 1/2/3/4/5', () => {
    expect([1, 2, 3, 4, 5].map((r) => socketCapacity(makeRank(r, r))))
      .toEqual([1, 2, 3, 4, 5])
  })

  it('未打孔的老装备孔数为 0,零迁移', () => {
    const it = makeRank(5)
    expect(it.holes).toBeUndefined()
    expect(socketsOf(it)).toEqual([])
    expect(gemModsOf(it)).toEqual({})
  })

  it('坏档孔槽自愈:孔数夹回上限、槽长按孔数重排、坏宝石 id 回落空孔', () => {
    const inv = useInventory()
    const it = makeRank(3) // 上限 3
    // 声明 2 孔,首槽是假宝石、次槽合法
    inv.items.push({ ...it, holes: 2, sockets: ['gem_evil_lvl1', 'gem_atk_lvl1'] } as EquipmentInstance)
    // 声明 99 孔(超上限)且槽长不足 → 夹回 2 孔、补齐空孔
    inv.items.push({ ...makeRank(2, 2), holes: 99, sockets: ['gem_atk_lvl1'] })
    inv.sanitize()
    expect(inv.items[0].holes).toBe(2)
    expect(inv.items[0].sockets).toEqual([null, 'gem_atk_lvl1'])
    expect(inv.items[1].holes).toBe(2) // rank2 上限 2
    expect(inv.items[1].sockets).toEqual(['gem_atk_lvl1', null])
  })
})

describe('镶嵌 / 拆卸 / 合成(store 动作)', () => {
  beforeEach(() => freshStores())

  it('占用空孔镶嵌,满孔拒绝;宝石 mods 进装备唯一出口', () => {
    const inv = useInventory()
    const it: EquipmentInstance = { ...makeRank(3), holes: 1, sockets: [null] }
    inv.items.push(it)
    inv.addGem('gem_atk_lvl1', 1)
    // 材料不足拒绝
    expect(inv.socketInto(it.uid, 0, 'gem_hp_lvl1').ok).toBe(false)
    // 孔位非法拒绝
    expect(inv.socketInto(it.uid, 5, 'gem_atk_lvl1').ok).toBe(false)
    // 镶嵌成功并扣石
    expect(inv.socketInto(it.uid, 0, 'gem_atk_lvl1')).toMatchObject({ ok: true })
    expect(inv.gemCount('gem_atk_lvl1')).toBe(0)
    const worn = inv.items[0]
    expect(worn.sockets?.[0]).toBe('gem_atk_lvl1')
    expect(gemModsOf(worn).attackPct).toBeCloseTo(0.015, 6)
    expect(equipmentMods(worn).mods.attackPct).toBeCloseTo(0.015, 6)
    // 满孔拒绝
    expect(inv.socketInto(it.uid, 0, 'gem_hp_lvl1').ok).toBe(false)
    expect(canSocket(worn, 0, 'gem_hp_lvl1')).toBe(false)
  })

  it('拆卸免费返还:石回持有、孔回落空', () => {
    const inv = useInventory()
    const it: EquipmentInstance = { ...makeRank(4), holes: 1, sockets: [null] }
    inv.items.push(it)
    inv.addGem('gem_spd_lvl2', 1)
    inv.socketInto(it.uid, 0, 'gem_spd_lvl2')
    expect(inv.gemCount('gem_spd_lvl2')).toBe(0)
    const r = inv.unsocketFrom(it.uid, 0)
    expect(r.ok).toBe(true)
    expect(r.gemId).toBe('gem_spd_lvl2')
    expect(inv.gemCount('gem_spd_lvl2')).toBe(1)
    expect(inv.items[0].sockets?.[0]).toBeNull()
    // 再拆空孔拒绝
    expect(inv.unsocketFrom(it.uid, 0).ok).toBe(false)
  })

  it('销毁器件先退还孔中宝石,不静默吞石', () => {
    const inv = useInventory()
    const it: EquipmentInstance = { ...makeRank(5), holes: 1, sockets: [null] }
    inv.items.push(it)
    inv.addGem('gem_hp_lvl1', 2)
    inv.socketInto(it.uid, 0, 'gem_hp_lvl1')
    inv.salvage(it.uid)
    expect(inv.gemCount('gem_hp_lvl1')).toBe(2)
  })

  it('三合一:扣 3 发 1;材料不足整批不动;五重不可再合', () => {
    const inv = useInventory()
    inv.addGem('gem_atk_lvl1', 2)
    expect(combineCheck('gem_atk_lvl1', 2).ok).toBe(false)
    expect(inv.combineGem('gem_atk_lvl1').ok).toBe(false)
    expect(inv.gemCount('gem_atk_lvl1')).toBe(2)
    inv.addGem('gem_atk_lvl1', 1)
    const r = inv.combineGem('gem_atk_lvl1')
    expect(r.ok).toBe(true)
    expect(r.out).toBe('gem_atk_lvl2')
    expect(inv.gemCount('gem_atk_lvl1')).toBe(0)
    expect(inv.gemCount('gem_atk_lvl2')).toBe(1)
    // 到顶
    inv.addGem('gem_acc_lvl5', 3)
    expect(inv.combineGem('gem_acc_lvl5')).toMatchObject({ ok: false })
    expect(inv.gemCount('gem_acc_lvl5')).toBe(3)
  })

  it('持有 sanitize:白名单 gem key、正整数、上限裁剪,坏档自愈', () => {
    const inv = useInventory()
    inv.gems = {
      gem_atk_lvl3: 4,
      gem_nope_lvl1: 2,
      gem_hp_lvl9: 1,
      gem_def_lvl2: -3,
      gem_crit_lvl1: 999999,
      evil: 1
    } as never
    inv.sanitize()
    expect(inv.gems['gem_atk_lvl3']).toBe(4)
    expect(inv.gems['gem_nope_lvl1']).toBeUndefined()
    expect(inv.gems['gem_hp_lvl9']).toBeUndefined()
    expect(inv.gems['gem_def_lvl2']).toBeUndefined()
    expect(inv.gems['gem_crit_lvl1']).toBe(9999)
  })

  it('转世:散装宝石散去(孔中石随封印器件走不在此测)', () => {
    const inv = useInventory()
    inv.addGem('gem_atk_lvl1', 5)
    inv.resetForRebirth(0)
    expect(Object.keys(inv.gems).length).toBe(0)
  })
})

describe('宝石 / 洗髓丹掉落(afterWin 唯一出口)', () => {
  beforeEach(() => freshStores())

  function rates(regionId: string, isBoss: boolean, n: number) {
    const region = regionDef(regionId)!
    let lvl1Wins = 0
    let lvl2 = 0
    let lvl1Count = 0
    let xisui = 0
    for (let i = 0; i < n; i++) {
      const l = afterWin(region, createRandom(), {
        isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 }
      })
      if (l.gems) {
        for (const [id, c] of Object.entries(l.gems)) {
          const lvl = parseGemId(id)?.level
          if (lvl === 1) { lvl1Wins++; lvl1Count += c }
          if (lvl === 2) lvl2++
        }
      }
      if (l.materials?.[XISUI_DAN_ID]) xisui++
    }
    return { lvl1Wins, lvl2, lvl1Count, xisui }
  }

  it('普通怪约 12% 掉一颗一重石,从不掉二重/洗髓丹', () => {
    const n = 4000
    const r = rates('r_qingyun', false, n)
    expect(r.lvl1Wins / n).toBeGreaterThan(0.08)
    expect(r.lvl1Wins / n).toBeLessThan(0.17)
    expect(r.lvl1Count).toBe(r.lvl1Wins) // 每次仅 1 颗
    expect(r.lvl2).toBe(0)
    expect(r.xisui).toBe(0)
  })

  it('首领约 60% 掉 1~2 颗一重石;tier≥5 约 15% 另掉二重石;20% 洗髓丹', () => {
    const n = 4000
    const hi = rates('r_shadowvale', true, n)
    expect(hi.lvl1Wins / n).toBeGreaterThan(0.54)
    expect(hi.lvl1Wins / n).toBeLessThan(0.66)
    expect(hi.lvl1Count / hi.lvl1Wins).toBeGreaterThan(1) // 1~2 颗,均值 >1
    expect(hi.lvl2 / n).toBeGreaterThan(0.10)
    expect(hi.lvl2 / n).toBeLessThan(0.21)
    expect(hi.xisui / n).toBeGreaterThan(0.15)
    expect(hi.xisui / n).toBeLessThan(0.26)
    // 低阶首领不出二重石
    const lo = rates('r_qingyun', true, 1500)
    expect(lo.lvl2).toBe(0)
  })
})

describe('宝石楼奖励与打孔上限(§5.7)', () => {
  it('每 3 层通关奖 1 颗 2 级宝石;非 3 的倍数不给', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(gemTowerReward))
      .toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1])
    expect(gemTowerReward(30)).toBe(1)
    expect(gemTowerReward(0)).toBe(0)
    expect(gemTowerReward(-3)).toBe(0)
  })

  it('仙品(rank5)孔上限 5;打孔石每日上限落数据为 5', () => {
    expect(socketCapacity(makeRank(5, 5))).toBe(5)
    expect(GEM_DRILL_DAILY_LIMIT).toBe(5)
  })
})

