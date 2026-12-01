// 药草 / 种子 / 灵土 —— 规格书 §9.2(灵田)、§9.4(药草五行)、§19「23_herb.json」。
//
// 三条纪律:
//  · 药草五行归属对齐 M1 的 tables/pillsSpec.HERBS_WUXING(规格书 §9.4「从配方反推」,
//    原文一味草可跨两行;M1 已收敛为单一五行,这里沿用,保证 22 丹方的灵气需求可被满足);
//  · 定义(五行/纯度/生长周期/种子渠道/品阶)在本表,持有数量存 inventory.materials;
//  · 所有数值在此集中,逻辑里不留魔法数字。

import type { Wuxing } from './tables/wuxing'

/** 种子获取渠道:1–4 级走灵田/炼器阁,5–9 级走药王谷(规格书 §9.2) */
export type SeedSource = 'lingtian' | 'yaowang'

export const SEED_SOURCE_LABEL: Record<SeedSource, string> = {
  lingtian: '洞府·灵田 / 炼器阁·聚四方',
  yaowang: '药王谷·神农后人'
}

/** 种子渠道分界:品阶 ≤ 此值走灵田,否则走药王谷 */
export const SEED_SOURCE_TIER_PIVOT = 4
/** 品阶上限(与规格书 1–9 级种子对齐) */
export const HERB_TIER_MAX = 9

/** 基准纯度:1 品药的五行初始纯度(纯度系数以此为参照,丹药故为小额) */
export const HERB_PURITY_BASE = 54
/** 每升一品纯度增量 */
export const HERB_PURITY_PER_TIER = 8
/** 每品生长秒数(离线按绝对时间戳生长,不另造时间源) */
export const HERB_GROW_SECONDS_PER_TIER = 300
/** 种子单价 = 每品价 × 品阶 */
export const SEED_COST_PER_TIER = 25
/** 每次收获的药草份数 */
export const HARVEST_YIELD = 1

/** 灵土:开拓灵田的材料,来源标注为奇遇兑换(规格书 §9.2 鼠年大吉) */
export const SOIL_ID = 'lingtu'
export const SOIL_NAME = '灵土'
/** 每块灵田所需的灵土数(开拓成本) */
export const SOIL_PER_PLOT = 1
/** 灵田地块上限 */
export const PLOT_MAX = 6
/** 奇遇兑换 1 份灵土所需灵石 */
export const SOIL_EXCHANGE_STONE = 500

/** 灵圃·加速:一份灵叶的效力(把成熟时刻往前拨的秒数)—— 按绝对时间戳拨,不另造时钟 */
export const PLOT_BOOST_SEC = 300
/** 每品加速一次的灵石价(复用既有灵石账,不新造加速道具) */
export const PLOT_BOOST_STONE_PER_TIER = 40

export interface HerbDef {
  id: string
  name: string
  wuxing: Wuxing
  /** 五行初始纯度(≥ pillsSpec 丹方需求的 minPurity) */
  basePurity: number
  /** 成熟所需秒数 */
  growSeconds: number
  /** 种子获取渠道 */
  seedSource: SeedSource
  /** 品阶 1–9 */
  tier: number
}

export interface SeedDef {
  id: string
  name: string
  herbId: string
  tier: number
  source: SeedSource
  /** 单价(灵石) */
  cost: number
}

/** 种植地块状态(持久化;空地块 soil='' seedId='' herbId='') */
export interface PlotState {
  /** 已开拓标记(灵土开拓后恒为 true;此处存灵土名以便展示) */
  soil: string
  seedId: string
  herbId: string
  plantedAt: number
  readyAt: number
}

const purityOf = (tier: number) => HERB_PURITY_BASE + tier * HERB_PURITY_PER_TIER
const growOf = (tier: number) => HERB_GROW_SECONDS_PER_TIER * tier
const sourceOf = (tier: number): SeedSource => (tier <= SEED_SOURCE_TIER_PIVOT ? 'lingtian' : 'yaowang')

/** 药草基座(品阶/渠道衍生的三字段由下方统一补齐) */
type HerbBase = Omit<HerbDef, 'basePurity' | 'growSeconds' | 'seedSource'>

/** 药草定义(25 味)—— 覆盖 22 丹方用到的全部药草,五行照抄文档表 */
const HERB_BASE: HerbBase[] = [
  // 1 品
  { id: 'sanqiucao', name: '三秋草', wuxing: '土', tier: 1 },
  { id: 'dicaogen', name: '地草根', wuxing: '水', tier: 1 },
  { id: 'jinqiancao', name: '金钱草', wuxing: '土', tier: 1 },
  // 2 品
  { id: 'guizhi', name: '桂枝', wuxing: '木', tier: 2 },
  { id: 'longdan', name: '龙胆', wuxing: '土', tier: 2 },
  { id: 'liuyeqing', name: '柳叶青', wuxing: '木', tier: 2 },
  // 3 品
  { id: 'qianxing', name: '千星', wuxing: '木', tier: 3 },
  { id: 'yunmu', name: '云母', wuxing: '木', tier: 3 },
  { id: 'renshen', name: '人参', wuxing: '水', tier: 3 },
  // 4 品
  { id: 'ningxuecao', name: '凝血草', wuxing: '水', tier: 4 },
  { id: 'kongqing', name: '空青', wuxing: '木', tier: 4 },
  { id: 'yuquan', name: '玉泉', wuxing: '土', tier: 4 },
  // 5 品
  { id: 'qixingcao', name: '七星草', wuxing: '金', tier: 5 },
  { id: 'dansha', name: '丹沙', wuxing: '水', tier: 5 },
  { id: 'hanxincao', name: '寒心草', wuxing: '水', tier: 5 },
  // 6 品
  { id: 'yansheguo', name: '衍蛇果', wuxing: '木', tier: 6 },
  { id: 'tianxinlan', name: '天心兰', wuxing: '木', tier: 6 },
  { id: 'jupocao', name: '聚魄草', wuxing: '木', tier: 6 },
  // 7 品
  { id: 'xingchengu', name: '星辰菇', wuxing: '金', tier: 7 },
  { id: 'huangjing', name: '黄精', wuxing: '水', tier: 7 },
  { id: 'wuyaohua', name: '巫妖花', wuxing: '木', tier: 7 },
  // 8 品
  { id: 'zhuqueyu', name: '朱雀羽', wuxing: '金', tier: 8 },
  { id: 'baihusuigu', name: '白虎碎骨', wuxing: '金', tier: 8 },
  { id: 'xuanyuqingteng', name: '玄玉青藤', wuxing: '金', tier: 8 },
  // 9 品
  { id: 'qinglongshen', name: '青龙参', wuxing: '水', tier: 9 }
]

export const HERBS: HerbDef[] = HERB_BASE.map((h) => ({
  ...h,
  basePurity: purityOf(h.tier),
  growSeconds: growOf(h.tier),
  seedSource: sourceOf(h.tier)
}))

const HERB_INDEX = new Map(HERBS.map((h) => [h.id, h]))

export function herbDef(id: string): HerbDef | undefined {
  return HERB_INDEX.get(id)
}

/** 种子由药草派生:每味药草一枚对应种子(id 前缀 seed_) */
export const SEEDS: SeedDef[] = HERBS.map((h) => ({
  id: `seed_${h.id}`,
  name: `${h.name}种子`,
  herbId: h.id,
  tier: h.tier,
  source: h.seedSource,
  cost: SEED_COST_PER_TIER * h.tier
}))

const SEED_INDEX = new Map(SEEDS.map((s) => [s.id, s]))

export function seedDef(id: string): SeedDef | undefined {
  return SEED_INDEX.get(id)
}

/** 灵土 + 全部药草/种子 id:inventory.materials 的合法键白名单(sanitize 用) */
export function herbMaterialIds(): string[] {
  return [SOIL_ID, ...HERBS.map((h) => h.id), ...SEEDS.map((s) => s.id)]
}

const HERB_MATERIAL_SET = new Set(herbMaterialIds())

export function isHerbMaterialId(id: string): boolean {
  return HERB_MATERIAL_SET.has(id)
}

/** 空地块工厂 */
export function emptyPlot(): PlotState {
  return { soil: '', seedId: '', herbId: '', plantedAt: 0, readyAt: 0 }
}

/** 地块剩余秒数:由成熟时间戳反推(与生长同一把尺,不另造第二套计时) */
export function plotRemainSec(readyAt: number, now: number): number {
  return Math.max(0, Math.ceil((readyAt - now) / 1000))
}

/** 地块是否已成熟可收(与 harvestPlot 的判定同源) */
export function plotRipe(plot: PlotState, now: number): boolean {
  return !!plot.herbId && now >= plot.readyAt
}
