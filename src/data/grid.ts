import type { GlyphName } from './glyphs'
import type { GridCellType, RegionDef } from '@/types'

// 诸域·走格子探索的**数据口径**(唯一一处):格子类型、地图尺寸、掷型权重、每格的展示元信息。
// 逻辑(生成/移动/触发)在 core/gridExplore —— 这里只放「配置」,便于 spec 直接审计。

/** 六类地标:不参与普通格权重,由 buildGrid 在确认性地图上单独安放。 */
export const GRID_LANDMARK_TYPES = ['stele', 'clinic', 'tear', 'ferry', 'shrine', 'post'] as const

export interface GridCellMeta {
  /** 面名:格子上那一行字 */
  name: string
  desc: string
  /** 面型图标(走全站唯一图形语言 data/glyphs,不自造 unicode) */
  glyph: GlyphName
}

/** 九种普通格 + 六类地标的展示元信息(键名即 GridCellType,视图可直接 :name) */
export const GRID_CELL_META: Record<GridCellType, GridCellMeta> = {
  start: { name: '起点', desc: '此行由此始。', glyph: 'home' },
  battle: { name: '遭遇', desc: '有妖挡道,须得打过。', glyph: 'battle' },
  elite: { name: '恶战', desc: '两只成群,凶险更甚。', glyph: 'danger' },
  event: { name: '际遇', desc: '途中有事,须做抉择。', glyph: 'star' },
  chest: { name: '遗宝', desc: '前人所遗,拾之无碍。', glyph: 'gem' },
  buff: { name: '机缘', desc: '天地灵气,助你一时。', glyph: 'check' },
  debuff: { name: '劫气', desc: '此地不祥,沾之减色。', glyph: 'seal' },
  lore: { name: '异闻', desc: '此地的旧事,听过的人不多。', glyph: 'scroll' },
  boss: { name: '关主', desc: '此地之主,击败即通关。', glyph: 'boss' },
  stele: { name: '古碑', desc: '碑上有字,拓或砸,只能选一样。', glyph: 'scroll' },
  clinic: { name: '药庐', desc: '灶上还温着一炉药。', glyph: 'sprout' },
  tear: { name: '劫眼', desc: '此处劫气凝而不散,踏入者少有全身而退。', glyph: 'danger' },
  ferry: { name: '渡口', desc: '一叶小舟,可渡人,也可载货。', glyph: 'breath' },
  shrine: { name: '山神庙', desc: '香火断了多年,神像还半睁着眼。', glyph: 'talisman' },
  post: { name: '荒驿', desc: '驿马瘦得只剩骨架,缰绳却还系着。', glyph: 'mail' }
}

/**
 * 非固定格(start/boss 固定)的掷型权重。
 *
 * lore(异闻)从 battle 里挪 0.10 出来:打怪是常态,不该占掉九成格子;
 * 一格异闻读 60 秒,比一场十几秒就点完的遭遇更值。权重总和仍守恒为 1。
 */
const BASE_WEIGHTS: Array<{ type: GridCellType; weight: number }> = [
  { type: 'battle', weight: 0.35 },
  { type: 'elite', weight: 0.12 },
  { type: 'event', weight: 0.15 },
  { type: 'chest', weight: 0.12 },
  { type: 'buff', weight: 0.08 },
  { type: 'debuff', weight: 0.08 },
  { type: 'lore', weight: 0.10 }
]

/** 地图列数:区阶越高越宽(tier1→4, tier12→7) */
export function gridCols(region: RegionDef): number {
  return region.gridSize?.cols ?? 3 + Math.ceil(region.tier / 3)
}

/** 地图行数:凶险越高越深(danger1→2, danger5→4);名场小图可用 gridSize 固定 */
export function gridRows(region: RegionDef): number {
  return region.gridSize?.rows ?? 1 + Math.ceil(region.danger / 2)
}

export function gridCellCount(region: RegionDef): number {
  return gridCols(region) * gridRows(region)
}

/**
 * 逐格权重:danger 越高,「恶战/劫气」越常见、「遭遇」相对越少 ——
 * 让高阶区域的格子地图真的更凶,而不是换汤不换药。
 */
export function cellWeights(region: RegionDef): Array<{ type: GridCellType; weight: number }> {
  // 名场小图自带逐地权重(讲席多际遇、妖领多恶战、幽禁峰多劫气……),不走 danger 推导
  if (region.gridWeights?.length) return region.gridWeights
  const bump = (region.danger - 1) * 0.06
  return BASE_WEIGHTS.map((w) => {
    if (w.type === 'elite' || w.type === 'debuff') return { ...w, weight: w.weight + bump }
    if (w.type === 'battle') return { ...w, weight: Math.max(0.1, w.weight - bump) }
    return w
  })
}

/** 善/恶 buff 候选(从 data/buffs 的 kind 划分;此处只列 id,取值时按 kind 过滤) */
export const GRID_CELL_GOOD_BUFFS = ['insight', 'vital', 'focus', 'shielded', 'blessed']
export const GRID_CELL_BAD_BUFFS = ['injury', 'poison', 'wound_light']
