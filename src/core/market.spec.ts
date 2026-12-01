import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useMarket } from '@/stores/market'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import {
  hotHomeTier, hotPrice, marketGoods, marketRankAt, marketSlotOf, materialPrice, pillPrice, type MarketGood
} from './market'
import { stoneByTier } from './formulas'
import { fieldRankAt } from '@/data/buildings'
import {
  BOSS_BOUNTY_STONE_N, MARKET_HOT_PREMIUM, MARKET_HOT_QTY,
  MARKET_MATERIAL_STONE_N, MARKET_PILL_QTY, MARKET_REFRESH_SEC
} from '@/data/constants'
import { gn, gnValue } from '@/utils/gnum'
import { clearRegionAndUnlockNext, applyEffects } from './exploration'
import { regionDef } from '@/data/regions'
import { eventDef } from '@/data/events'
import type { PillDef } from '@/types'

/**
 * 坊市:灵石的大出口。
 * 四条红线:买卖结算原子(不够一分不动)、货架按时间派生(离线同律)、
 * 价格只走 stoneByTier 一把尺、每区每世一次的首领赏金不重发。
 */

/** 稳定时辰:任意真值都行,只要落在 MARKET_REFRESH_SEC 的格子里 */
const NOW = MARKET_REFRESH_SEC * 1000 * 100

function slotOf(now: number): number {
  return Math.floor(now / 1000 / MARKET_REFRESH_SEC)
}

function shelfOf(tier: number, major: number): MarketGood[] {
  return marketGoods(slotOf(NOW), tier, major)
}

describe('货架:派生与纪律', () => {
  it('同一时辰同一阶,货架完全一致(确定性是离线同律的根)', () => {
    const a = shelfOf(4, 3)
    const b = shelfOf(4, 3)
    expect(a.map((g) => g.key)).toEqual(b.map((g) => g.key))
    expect(a.map((g) => gnValue(g.price))).toEqual(b.map((g) => gnValue(g.price)))
  })

  it('中期货架四类俱全:灵材×2 + 丹药×2 + 装备×1 + 紧俏货×1', () => {
    const goods = shelfOf(4, 3)
    expect(goods.filter((g) => g.kind === 'material').length).toBe(2)
    expect(goods.filter((g) => g.kind === 'pill').length).toBe(2)
    expect(goods.filter((g) => g.kind === 'equip').length).toBe(1)
    expect(goods.filter((g) => g.kind === 'hot').length).toBe(1)
    expect(goods.every((g) => gnValue(g.price) > 0)).toBe(true)
  })

  it('品阶与灵材价全走既有尺:fieldRankAt 同口径、价格 = stoneByTier × 固定常量', () => {
    expect(marketRankAt(4)).toBe(fieldRankAt(4))
    expect(marketRankAt(99)).toBe(5) // 封顶五品
    expect(gnValue(materialPrice(4))).toBeCloseTo(gnValue(stoneByTier(4, MARKET_MATERIAL_STONE_N)))
  })

  it('丹药价锚在其丹方石阶上(不是坊市阶)', () => {
    const p = { id: 'x', name: '', desc: '', quality: 1, kind: 'instant', minMajor: 0, recipe: { herb: 1, stoneTier: 5 } } as PillDef
    expect(gnValue(pillPrice(p))).toBeCloseTo(gnValue(stoneByTier(5, 6)))
  })

  it('紧俏货 = 紧俏材料主场阶单价 × 溢价 × 件数(2026-10 复审:锚在材料自身品阶,不在当前坊市阶)', () => {
    expect(gnValue(hotPrice(4)))
      .toBeCloseTo(gnValue(materialPrice(hotHomeTier(4))) * MARKET_HOT_PREMIUM * MARKET_HOT_QTY)
    // 真实溢价跨阶恒定:高阶坊市卖的是低一品的「回刷便利」,价格不随买家境界复利
    // (旧锚在 t12 漂到 61.9×,高到无人成交)
    for (const t of [1, 4, 8, 12]) {
      const realPremium = gnValue(hotPrice(t)) / gnValue(materialPrice(hotHomeTier(t))) / MARKET_HOT_QTY
      expect(realPremium, `t${t} 紧俏真实溢价偏离常量`).toBeCloseTo(MARKET_HOT_PREMIUM, 6)
    }
  })

  it('低境界(筑基前)不开市', () => {
    freshStores()
    const player = usePlayer()
    const market = useMarket()
    player.major = 0
    market.ensure(NOW)
    expect(market.unlocked).toBe(false)
    expect(market.rows.length).toBe(0)
    expect(market.buy('mat:m_herb_common').ok).toBe(false)
  })

  it('marketSlotOf:时间直接换算时辰号', () => {
    expect(marketSlotOf(NOW)).toBe(slotOf(NOW))
  })
})

describe('买卖结算', () => {
  it('买灵材:扣石、入账、记 sold、记成交数 —— 一步不少', () => {
    freshStores()
    usePlayer().major = 2
    const market = useMarket()
    const res = useResources()
    const inv = useInventory()
    market.ensure(NOW)
    const mat = market.rows.find((g) => g.kind === 'material')!
    res.spiritStone = gn(1e6)
    const before = gnValue(res.spiritStone)
    expect(market.buy(mat.key).ok).toBe(true)
    expect(inv.materialCount(mat.materialId!)).toBe(1)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - gnValue(mat.price))
    expect(market.isSold(mat.key)).toBe(true)
    expect(useGame().counters.marketDeals).toBe(1)
  })

  it('买丹药与紧俏货:按格位数量入账', () => {
    freshStores()
    usePlayer().major = 3
    const market = useMarket()
    const res = useResources()
    const inv = useInventory()
    market.ensure(NOW)
    res.spiritStone = gn(1e9)
    const pill = market.rows.find((g) => g.kind === 'pill')!
    expect(market.buy(pill.key).ok).toBe(true)
    expect(inv.pills[pill.pillId!]).toBe(MARKET_PILL_QTY)
    const hot = market.rows.find((g) => g.kind === 'hot')!
    expect(market.buy(hot.key).ok).toBe(true)
    expect(inv.materialCount(hot.materialId!)).toBe(MARKET_HOT_QTY)
  })

  it('买装备:进背包的就是货架上那一件', () => {
    freshStores()
    usePlayer().major = 3
    const market = useMarket()
    const res = useResources()
    const inv = useInventory()
    market.ensure(NOW)
    const eq = market.rows.find((g) => g.kind === 'equip')!
    res.spiritStone = gn(1e9)
    expect(market.buy(eq.key).ok).toBe(true)
    expect(inv.items.length).toBe(1)
    expect(inv.items[0].templateId).toBe(eq.equip!.templateId)
    expect(inv.items[0].qualityRank).toBe(eq.equip!.qualityRank)
  })

  it('灵石不足:拒绝、一分不动、不算成交', () => {
    freshStores()
    usePlayer().major = 3
    const market = useMarket()
    const res = useResources()
    market.ensure(NOW)
    res.spiritStone = gn(0.5) // 一定不够
    const target = market.rows.find((g) => !market.isSold(g.key))!
    const r = market.buy(target.key)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('灵石不足')
    expect(market.isSold(target.key)).toBe(false)
    expect(useGame().counters.marketDeals ?? 0).toBe(0)
  })

  it('同一格不能买第二次', () => {
    freshStores()
    usePlayer().major = 3
    const market = useMarket()
    const res = useResources()
    market.ensure(NOW)
    res.spiritStone = gn(1e9)
    const mat = market.rows.find((g) => g.kind === 'material')!
    expect(market.buy(mat.key).ok).toBe(true)
    const before = gnValue(res.spiritStone)
    expect(market.buy(mat.key).ok).toBe(false)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before)
  })
})

describe('刷新边界(离线 = 同一函数 × 更长 dt)', () => {
  it('同一时辰内已售格保持已售;跨过时辰边界即换货清空', () => {
    freshStores()
    usePlayer().major = 3
    const market = useMarket()
    const res = useResources()
    market.ensure(NOW)
    res.spiritStone = gn(1e9)
    const mat = market.rows.find((g) => g.kind === 'material')!
    market.buy(mat.key)
    // 时辰未到:不换货
    expect(market.ensure(NOW + 1000)).toBe(false)
    expect(market.isSold(mat.key)).toBe(true)
    // 跨过边界:换货且清空 sold
    expect(market.ensure(NOW + MARKET_REFRESH_SEC * 1000)).toBe(true)
    expect(market.isSold(mat.key)).toBe(false)
    expect(market.slot).toBe(slotOf(NOW + MARKET_REFRESH_SEC * 1000))
  })

  it('长离线一次推进多个时辰:归来货架直接落位当期', () => {
    freshStores()
    const market = useMarket()
    // 模拟离线 3 个时辰后归来:一次 ensure 即对上账
    expect(market.ensure(NOW + MARKET_REFRESH_SEC * 1000 * 3)).toBe(true)
    expect(market.slot).toBe(slotOf(NOW) + 3)
  })

  it('sanitize:坏档自愈(时辰号非数、sold 非数组)', () => {
    freshStores()
    const market = useMarket()
    ;(market as unknown as { slot: number }).slot = Number.NaN
    ;(market as unknown as { sold: unknown }).sold = 'oops'
    market.sanitize()
    expect(Number.isFinite(market.slot)).toBe(true)
    expect(Array.isArray(market.sold)).toBe(true)
  })
})

describe('首领赏金:每区每世一次', () => {
  it('首通发放 stoneByTier(区阶, 赏金 N),再通不重发', () => {
    freshStores()
    const adv = useAdventure()
    const res = useResources()
    const game = useGame()
    const region = regionDef('r_qingyun')!
    const before = gnValue(res.spiritStone)
    clearRegionAndUnlockNext(region)
    expect(adv.cleared).toContain('r_qingyun')
    expect(gnValue(res.spiritStone)).toBeCloseTo(before + gnValue(stoneByTier(region.tier, BOSS_BOUNTY_STONE_N)))
    expect(game.counters.bossBounties).toBe(1)
    // 复战同区首领:不再发钱(刷首领不能变成刷钱)
    clearRegionAndUnlockNext(region)
    expect(game.counters.bossBounties).toBe(1)
  })
})

describe('际遇灵石随阶伸缩(tier 字段接入结算)', () => {
  it('applyEffects 的 stone 按 stoneByTier(tier, amount) 入账', () => {
    freshStores()
    const res = useResources()
    res.spiritStone = gn(0) // resources 初始自带 20 灵石,归零再验
    applyEffects([{ type: 'stone', tier: 4, amount: 30 }])
    expect(gnValue(res.spiritStone)).toBeCloseTo(gnValue(stoneByTier(4, 30)))
  })

  it('新坊市事件已入池:「卖」的 outcomes 全带正阶,「收」有付费选项', () => {
    const sell = eventDef('ev_hawkgoods')
    const buy = eventDef('ev_warehouse')
    expect(sell).toBeTruthy()
    expect(buy).toBeTruthy()
    const sellTiers = sell!.choices
      .flatMap((c) => c.outcomes)
      .flatMap((o) => o.effects)
      .filter((f) => f.type === 'stone')
      .map((f) => f.tier)
    expect(sellTiers.length).toBeGreaterThan(0)
    expect(Math.min(...sellTiers)).toBeGreaterThan(0)
    expect(buy!.choices.some((c) => (c.cost?.stone ?? 0) > 0)).toBe(true)
    // 两场都该有默认项(离线代拍板的回落口径)
    expect(sell!.choices.some((c) => c.isDefault)).toBe(true)
    expect(buy!.choices.some((c) => c.isDefault)).toBe(true)
  })
})
