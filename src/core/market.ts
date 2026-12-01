// 坊市:灵石的大出口(纯函数层)。货架按时辰派生 —— 同一时辰任何人看到的都是同一批货,
// 离线回来货架按 elapsed 自然推进,不落盘、无迁移(存档只记「这一时辰买走了哪几格」)。
// 价格纪律:全部经 stoneByTier 伸缩,不许在此出现第二套成长曲线。

import type { EquipmentInstance, PillDef } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { gnMulN, type GNum } from '@/utils/gnum'
import {
  MARKET_EQUIP_STONE_N, MARKET_HOT_PREMIUM, MARKET_HOT_QTY,
  MARKET_MATERIAL_STONE_N, MARKET_PILL_QTY, MARKET_PILL_SLOTS, MARKET_PILL_STONE_N, MARKET_REFRESH_SEC
} from '@/data/constants'
import { TRIAL_TOWER_TICKET_WENCAI } from '@/data/towers'
import { fieldRankAt } from '@/data/buildings'
import { MATERIALS, type MaterialDef } from '@/data/materials'
import { PILLS, pillDef } from '@/data/pills'
import { qualityByRank } from '@/data/qualities'
import { templateDef } from '@/data/equipment'
import { DIVINE_STONE_N } from './divine'
import { stoneByTier } from './formulas'
import { generateEquipment } from './equipGen'
import { cardNameOf, cardQualityForMajor, type DaoistQuality } from '@/data/companions'

export type MarketGoodKind = 'material' | 'pill' | 'equip' | 'hot' | 'card'

export interface MarketGood {
  /** 格位键:同一时辰内稳定;买走即入 sold 名单 */
  key: string
  kind: MarketGoodKind
  name: string
  desc: string
  /** 购入数量(装备为 1) */
  qty: number
  price: GNum
  materialId?: string
  pillId?: string
  /** 紧俏货标记:溢价买常掉落物,付的是「不去刷」的时间 */
  hot?: boolean
  /** 装备格:确定性生成的实物(只活在货架里,买入时才进背包) */
  equip?: EquipmentInstance
  /** 人物卡格:本格产出的卡档(买入直入对应档的人物卡账) */
  cardQuality?: DaoistQuality
}

/** 当前货架属于哪个时辰(时间直接派生,离线同律:归来即已换过货) */
export function marketSlotOf(now: number): number {
  return Math.floor(now / 1000 / MARKET_REFRESH_SEC)
}

/** 区域阶 → 坊市品阶:与灵田 fieldRankAt 同一把尺(每两档抬一品,封顶五品) */
export function marketRankAt(tier: number): number {
  return fieldRankAt(Math.max(1, tier))
}

export function materialPrice(tier: number): GNum {
  return stoneByTier(tier, MARKET_MATERIAL_STONE_N)
}

export function pillPrice(p: PillDef): GNum {
  return stoneByTier(Math.max(1, p.recipe?.stoneTier ?? 1), MARKET_PILL_STONE_N)
}

export function equipPrice(tier: number): GNum {
  return stoneByTier(tier, MARKET_EQUIP_STONE_N)
}

/** 坊市货架上「人物卡」一格的件数(道侣激活材料,给灵石一条稳定的买家) */
export const MARKET_CARD_QTY = 3
/** 人物卡一格的 stoneByTier 档量 */
export const MARKET_CARD_STONE_N = 25

export function cardPrice(tier: number): GNum {
  return stoneByTier(tier, MARKET_CARD_STONE_N)
}

/**
 * 紧俏材料品阶(市品低一品,封 1 品)的「主场阶」:fieldRankAt 首次产该品的阶。
 * rank1→t1、rank2→t2、rank3→t4、rank4→t6、rank5→t8(与 fieldRankAt 同式反推)。
 */
export function hotHomeTier(tier: number): number {
  const hotRank = Math.max(1, marketRankAt(tier) - 1)
  return hotRank <= 1 ? 1 : hotRank * 2 - 2
}

/**
 * 紧俏货价:紧俏材料**自身品阶主场阶**的灵材单价 × 溢价 × 件数。
 *
 * 2026-10 复审修正:旧锚是 materialPrice(当前坊市阶)。低阶时坊市品阶随阶涨,锚还像样;
 * 一旦品阶在五品封顶(t≥9),价格仍按当前阶复利,材料却恒为四品 —— 真实溢价从名义 2.5×
 * 漂到 t10 17×、t12 61.9×(=2.5×1.9^5),高到无人成交,这个 sink 名存实亡。
 * 锚回主场阶后,对该材料本阶市价的真实溢价恒为 MARKET_HOT_PREMIUM(2.5×):
 * 玩家付的是「不回低阶区刷这批材料」的时间,价格跟材料的刷取成本走,不随买家境界膨胀。
 */
export function hotPrice(tier: number): GNum {
  return gnMulN(materialPrice(hotHomeTier(tier)), MARKET_HOT_PREMIUM * MARKET_HOT_QTY)
}

/**
 * 某一时辰的整面货架:灵材两件(丹材/器材各一)+ 丹药两味 + 随机装备一件 + 紧俏货一件。
 * 种子只取「时辰 + 区域阶」:同一时辰同一阶,货架完全一致 —— 确定性是离线同律的根。
 */
export function marketGoods(slot: number, tier: number, major: number): MarketGood[] {
  const rng = createRandom(slot * 7919 + Math.max(1, tier) * 104729)
  const rank = marketRankAt(tier)
  const goods: MarketGood[] = []

  // 灵材两件:补「种与炼之间断的那截」—— 田里长的、怪身上掉的,市上也都收着
  const herbPool = MATERIALS.filter((m) => m.use === '炼丹' && m.rank === rank)
  const orePool = MATERIALS.filter((m) => m.use === '炼器' && m.rank === rank)
  for (const pool of [herbPool, orePool]) {
    const m: MaterialDef | undefined = pool.length ? rng.pick(pool) : undefined
    if (m) {
      goods.push({
        key: `mat:${m.id}`, kind: 'material', name: m.name, desc: m.desc,
        qty: 1, price: materialPrice(tier), materialId: m.id
      })
    }
  }

  // 丹药两味:品阶不超坊市品阶,且当前境界服得下 —— 引 pills 既有 id,不另立丹方
  const pillPool = PILLS.filter((p) => p.quality <= rank && p.minMajor <= major)
  const picked: string[] = []
  for (let i = 0; i < MARKET_PILL_SLOTS && pillPool.length; i++) {
    const p = rng.pick(pillPool.filter((x) => !picked.includes(x.id)))
    if (!p) break
    picked.push(p.id)
    goods.push({
      key: `pill:${p.id}`, kind: 'pill', name: p.name, desc: p.desc,
      qty: MARKET_PILL_QTY, price: pillPrice(p), pillId: p.id
    })
  }

  // 随机装备一件:阶随玩家,成色走掉落同一条 qualityForTier —— 市上淘货也是看脸
  const eq = generateEquipment(tier, rng)
  goods.push({
    key: 'equip', kind: 'equip',
    name: templateDef(eq.templateId).name,
    desc: `${qualityByRank(eq.qualityRank).name} · ${eq.affixes.length} 条词条`,
    qty: 1, price: equipPrice(tier), equip: eq
  })

  // 紧俏货一件:低一品的常掉落物,十件一起走,溢价买断 —— 刷得出来就别买
  const hotRank = Math.max(1, rank - 1)
  const hotPool = MATERIALS.filter((m) => m.rank === hotRank)
  const hm = hotPool.length ? rng.pick(hotPool) : herbPool[0]
  if (hm) {
    goods.push({
      key: `hot:${hm.id}`, kind: 'hot', hot: true, name: hm.name,
      desc: '紧俏货 —— 行情看涨,价高者得',
      qty: MARKET_HOT_QTY, price: hotPrice(tier), materialId: hm.id
    })
  }

  // 人物卡一格:道侣激活材料,给灵石留一条稳定出口(客栈是小额日限,挂机看脸)。
  // 固定成格、不参与随机 —— 玩家要攒道侣材料时有处可买,不必赌货架刷不刷得出来。
  // 档位跟着当前大境界走:低境界刷不出顶档卡,高境界也不必回头买低档。
  const cardQ = cardQualityForMajor(major)
  goods.push({
    key: `card:${cardQ}`, kind: 'card', name: cardNameOf(cardQ), cardQuality: cardQ,
    desc: '道侣激活所需 —— 客栈、历练、坊市三处都能得',
    qty: MARKET_CARD_QTY, price: cardPrice(tier)
  })

  return goods
}

/** 丹药名:给结算提示用(不引 UI) */
export function pillNameOf(id?: string): string {
  return (id && pillDef(id)?.name) || ''
}

// ============================================================
// 坊市五子功能(§13.2):算卦 / 聚宝阁 / 客栈 / 鉴宝楼 / 典当铺。
// 纯函数与常量只在此立口径;实际账目由 stores/market 落。
// 价格一律走 stoneByTier(经济唯一曲线),不出现魔法数字。
// ============================================================

// ---------- 一、算卦:三卦对齐 divine(兑=法宝、巽=配件、离=秘籍) ----------

export type TrigramId = 'dui' | 'xun' | 'li'

export interface TrigramDef {
  id: TrigramId
  name: string
  gua: string
  /** 卦象所指:法宝 / 配件 / 秘籍 */
  kind: 'artifact' | 'accessory' | 'manual'
  desc: string
}

/**
 * 八卦摊三卦。兑卦走既有 divine(法宝池与首领掉落的同一个池函数),
 * 巽/离是坊市在法宝之外新开的两条「抽配 / 抽秘籍」路子 —— 共用同一份卦资尺。
 */
export const TRIGRAMS: TrigramDef[] = [
  { id: 'dui', name: '兑卦', gua: '兑为泽', kind: 'artifact', desc: '抽法宝(走八卦摊,与 divine 同源)' },
  { id: 'xun', name: '巽卦', gua: '巽为风', kind: 'accessory', desc: '抽配件(法宝附件 · 一件器物)' },
  { id: 'li', name: '离卦', gua: '离为火', kind: 'manual', desc: '抽秘籍(功法残页,按阶入账)' }
]

export function trigramById(id: string): TrigramDef | undefined {
  return TRIGRAMS.find((t) => t.id === id)
}

/** 单卦卦资:与 divine 同一把尺(此处只标量,池与抽取在 divine) */
export const TRIGRAM_STONE_N = DIVINE_STONE_N

/** 巽卦所得「配件」:按玩家阶生成一件器物(与掉落同源的 equipGen) */
export function drawAccessory(tier: number, rng: RandomService): EquipmentInstance {
  return generateEquipment(Math.max(1, tier), rng)
}

/** 离卦所得「秘籍」残页阶:按玩家阶映射到 1~3 品残页 */
export function manualPageRank(tier: number): number {
  if (tier >= 9) return 3
  if (tier >= 4) return 2
  return 1
}
/** 离卦每次得残页数 */
export const TRIGRAM_MANUAL_PAGES = 3

// ---------- 二、聚宝阁(文采值 / 钻石兑换,有每日次数限制) ----------

/** 文采值换试剑涯门票:与 data/towers 同一条 500 口径(唯一真值) */
export const TREASURE_WENCAI_TICKET_COST = TRIAL_TOWER_TICKET_WENCAI
/** 钻石袋的 stoneByTier 档量:1 钻石 = stoneByTier(阶, 60) 灵石 */
export const TREASURE_DIAMOND_STONE_N = 60
/** 聚宝阁每日兑换次数上限 */
export const TREASURE_DAILY_LIMIT = 3

export interface TreasureOffer {
  id: string
  name: string
  /** 花的货币 id(文采值 / 钻石) */
  costKind: 'wencaizhi' | 'zuanshi'
  cost: number
  desc: string
}

export const TREASURE_OFFERS: TreasureOffer[] = [
  { id: 'trial_ticket', name: '试剑涯门票', costKind: 'wencaizhi', cost: TREASURE_WENCAI_TICKET_COST, desc: `以 ${TREASURE_WENCAI_TICKET_COST} 文采值换一张试剑涯门票` },
  { id: 'stone_pack', name: '灵石袋', costKind: 'zuanshi', cost: 1, desc: '一枚钻石换一袋灵石(随阶)' }
]

export function treasureOfferById(id: string): TreasureOffer | undefined {
  return TREASURE_OFFERS.find((o) => o.id === id)
}

/** 钻石袋的灵石量(随阶走同一把尺) */
export function treasureStonePack(tier: number): GNum {
  return stoneByTier(Math.max(1, tier), TREASURE_DIAMOND_STONE_N)
}

// ---------- 三、客栈(每日 3 次免费帮道侣 + 3 次免费抽碎片) ----------

/** 客栈每日免费帮道侣次数 */
export const INN_FREE_AID_PER_DAY = 3
/** 客栈每日免费抽碎片次数 */
export const INN_FREE_SHARD_PER_DAY = 3
/** 帮道侣一次所得侠义 */
export const INN_AID_XIAYI = 5
/** 抽碎片一次所得阅历(碎片另给人物卡,见 INN_SHARD_CARDS) */
export const INN_SHARD_YUELI = 2
/** 免费次数用尽后,抽碎片一次的灵石价 n 口径 */
export const INN_SHARD_STONE_N = 12
/** 客栈·帮道侣一次所得的人物卡 */
export const INN_AID_CARDS = 1
/** 客栈·抽碎片一次所得的人物卡(碎片即卡) */
export const INN_SHARD_CARDS = 2
/**
 * 客栈每日产出的人物卡上限(免费 + 付费合计)。
 * 免费次数外可花灵石继续抽,若无此闸,付费就成了刷卡口子 —— 封顶 9 张/日:
 * 最低一档也要 30 张,客栈只够「细水」,大头仍要挂机与坊市。
 */
export const INN_DAILY_CARD_CAP = INN_FREE_AID_PER_DAY * INN_AID_CARDS + INN_FREE_SHARD_PER_DAY * INN_SHARD_CARDS

/** 客栈付费抽碎片的灵石价 */
export function innShardPrice(tier: number): GNum {
  return stoneByTier(Math.max(1, tier), INN_SHARD_STONE_N)
}

// ---------- 四、鉴宝楼(随机档) ----------

/** 鉴宝一次灵石价 n 口径 */
export const APPRAISAL_STONE_N = 30
/** 鉴宝出的器物品质档区间(随机档) */
export const APPRAISAL_RANK_MIN = 2
export const APPRAISAL_RANK_MAX = 5

/** 鉴宝价 */
export function appraisalPrice(tier: number): GNum {
  return stoneByTier(Math.max(1, tier), APPRAISAL_STONE_N)
}

/** 随机抽一个品质档(闭区间) */
export function appraisalRank(rng: RandomService): number {
  return rng.int(APPRAISAL_RANK_MIN, APPRAISAL_RANK_MAX)
}

// ---------- 五、典当铺(卖阅历换钱) ----------

/** 典当铺以阅历换灵石的兑换单位:每 PAWN_YUELI_UNIT 阅历折 PAWN_STONE_N 档灵石 */
export const PAWN_YUELI_UNIT = 10
export const PAWN_STONE_N = 5

/** 典当灵石量:阅历按 10 点一档折 stoneByTier(阶, 5×档数) */
export function pawnStone(tier: number, yueli: number): GNum {
  const deals = Math.max(0, Math.floor(yueli / PAWN_YUELI_UNIT))
  if (deals <= 0) return { m: 0, e: 0 }
  return stoneByTier(Math.max(1, tier), deals * PAWN_STONE_N)
}

// ---------- 侠义兑称号(§13.1:1.5 万换 1 个) ----------

/** 侠义换称号的价:15000 侠义 → 解锁称号「侠名远播」 */
export const XIAYI_TITLE_COST = 15000
/** 侠义称号 id(解锁条件 = 计数 xiayiTitles ≥ 1) */
export const XIAYI_TITLE_ID = 't_xiayi'
