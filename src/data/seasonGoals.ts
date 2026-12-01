// 赛季里程「本季三愿」——只读展示，不新增领取或发奖链路。
//
// 三愿是赛季通行证的方向标：档位本身已有奖励，这里只把「走到哪一步、下一愿是什么」
// 讲清楚。阈值必须落在赛季 maxTier 内，且按档位递增；不引入第二套经验或货币。

import type { GlyphName } from './glyphs'

export interface SeasonGoalDef {
  id: string
  /** 达成档位 */
  tier: number
  /** 两字愿名 */
  name: string
  /** 一句愿文（界面一行内读完） */
  line: string
  glyph: GlyphName
}

export const SEASON_GOALS: SeasonGoalDef[] = [
  { id: 'sg_rekindle', tier: 5, name: '续火', line: '让第一缕道火在你手里续上。', glyph: 'star' },
  { id: 'sg_night', tier: 15, name: '照夜', line: '把长夜走成一条可认的路。', glyph: 'seal' },
  { id: 'sg_return', tier: 25, name: '归墟', line: '走到旧世界的尽头，替后来者留一盏灯。', glyph: 'breath' }
]
