import type { GNum } from '@/utils/gnum'
import { stoneByTier } from '@/core/formulas'
import { TRIB_WARD_STONE_N } from './constants'

// 劫前准备:「备劫物」——劫前一次性买下的护持,只写 buff mods,
// 由既有 buildTribulationPanel 读入(与「渡劫丹」p_dujie → tribguard 同一范式),
// 不新增任何面板路径、不另算一套数值。
//
// 两件都是「花灵石、立刻得 buff」的直购,与劫中「焚符」同为灵石出口;
// 比渡劫丹更专、更薄,给不及备丹的玩家一个补救的口子 —— 代价仍真实(灵石按阶涨)。

export type TribPrepId = 'ward' | 'temper'

export interface TribPrepDef {
  id: TribPrepId
  name: string
  /** 一句话作用 */
  desc: string
  /** 施予的 buff(必须已在 data/buffs 注册) */
  buffId: string
  /** 单件灵石 = stoneByTier(劫阶, n) 里的 n */
  stoneN: number
}

export const TRIB_PREPS: TribPrepDef[] = [
  {
    id: 'ward', name: '布阵符', desc: '劫前布下御劫之阵,护持增厚。',
    buffId: 'tribward', stoneN: TRIB_WARD_STONE_N
  },
  {
    id: 'temper', name: '温养符', desc: '劫前温养气血,劫中绵续生机。',
    buffId: 'tribtemper', stoneN: TRIB_WARD_STONE_N
  }
]

const BY_ID = new Map(TRIB_PREPS.map((p) => [p.id, p]))

export function tribPrepDef(id: string): TribPrepDef | undefined {
  return BY_ID.get(id as TribPrepId)
}

/** 备劫物价:stoneByTier(劫阶, n) —— 与焚符/坊市同一把尺。劫阶 = 要踏入的那一境 */
export function tribPrepCost(id: TribPrepId, major: number): GNum {
  const def = BY_ID.get(id)
  return stoneByTier(major + 1, def?.stoneN ?? TRIB_WARD_STONE_N)
}

/** 坏档/非法 id 自愈:只认注册表 */
export function sanitizeTribPrepId(v: unknown): TribPrepId | '' {
  return typeof v === 'string' && BY_ID.has(v as TribPrepId) ? (v as TribPrepId) : ''
}
