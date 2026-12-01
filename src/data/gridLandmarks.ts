import type { GridLandmarkType, RegionDef } from '@/types'
import type { GlyphName } from './glyphs'

// 走格 2.0·四类地标的数据口径。
// 这里只放「叫什么、卖什么价」;能不能选、选完落什么账,统一在 core/gridExplore。

export interface GridLandmarkDef {
  name: string
  /** 一句面语:与格子上的 desc 分开,地标卡里再读一遍 */
  line: string
  glyph: GlyphName
}

export const GRID_LANDMARKS: Record<GridLandmarkType, GridLandmarkDef> = {
  stele: { name: '古碑', line: '碑阴有旧文,拓下来是认知,砸开了是材料。', glyph: 'scroll' },
  clinic: { name: '药庐', line: '炉火未熄,坐堂的却不见人影。', glyph: 'sprout' },
  tear: { name: '劫眼', line: '地裂如眼,劫气自缝里往上涌。', glyph: 'danger' },
  ferry: { name: '渡口', line: '舟子只问一句:渡人,还是渡货?', glyph: 'breath' },
  shrine: { name: '山神庙', line: '香火断了多年,神像半睁着眼,像在等谁开口。', glyph: 'talisman' },
  post: { name: '荒驿', line: '驿马瘦得只剩骨架,槽里却还留着半把草料。', glyph: 'mail' }
}

/** 地标只做本地价,不引新货币;价随区域阶位、凶险与本地凶名浮动。 */
export function landmarkPrice(
  region: RegionDef, kind: 'clinic' | 'ferry' | 'shrine' | 'post', pressure = 0
): number {
  const base = kind === 'clinic' ? 45 : kind === 'ferry' ? 90 : kind === 'shrine' ? 35 : 55
  const tierPart = region.tier * 18
  const dangerPart = Math.max(0, region.danger - 1) * 12
  const pressurePart = Math.max(0, Math.min(9, pressure)) * 0.08
  return Math.round((base + tierPart + dangerPart) * (1 + pressurePart))
}
