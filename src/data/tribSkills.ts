// 劫中出招:把「接劫姿态」从渡劫前预置的 standing order,升格为**渡劫当场逐道出招**。
//
// 一场劫分若干道,每落一道,玩家选一个招式接它 —— 「硬扛」是默认答案,其余招式写死代价
// (与 data/tactics.ts / data/tribulationDecisions 同一纪律:没有代价的选择不是选择)。
// 经文/代价全落这里,业务代码零魔法数字;焚符价与封韵价复用 data/tribulationDecisions
// 的同一把尺(tribBurnStoneCost / tribSealWudaoCost),不造第二套曲线。

import type { GNum } from '@/utils/gnum'
import { TRIB_BURN_RESTORE, TRIB_SEAL_RESTORE, TRIB_SKILL_FOCUS_CUT } from './constants'
import { tribBurnStoneCost, tribSealWudaoCost } from './tribulationDecisions'

export type TribSkillId = 'endure' | 'focus' | 'burn_charm' | 'yield' | 'seal_wudao'

export interface TribSkillDef {
  id: TribSkillId
  name: string
  desc: string
  /** 一场劫最多用几次;0 = 不限 */
  maxUses: number
  /** 本道伤害折减(凝神守一);0 = 无 */
  cut?: number
  /** 本道回池(焚符/封韵);0 = 无 */
  restore?: number
  /** 代价文案(必须显式写出代价) */
  cost: string
}

export const TRIB_SKILLS: TribSkillDef[] = [
  {
    id: 'endure', name: '硬扛',
    desc: '天威几分,受几分。',
    maxUses: 0,
    cost: '无代价,也无后手'
  },
  {
    id: 'focus', name: '凝神守一',
    desc: '敛神聚气,卸去这一道的几分锋芒。',
    maxUses: 1, cut: TRIB_SKILL_FOCUS_CUT,
    cost: '一场劫只能用一次'
  },
  {
    id: 'burn_charm', name: '焚符强渡',
    desc: '符尽火起,把命从劫里捞回来一次。',
    maxUses: 1, restore: TRIB_BURN_RESTORE,
    cost: '耗灵石按阶涨;符尽则命尽'
  },
  {
    id: 'seal_wudao', name: '封韵续命',
    desc: '烧掉攒下的道韵,换一口气。',
    maxUses: 1, restore: TRIB_SEAL_RESTORE,
    cost: '耗道韵随境界涨;这些韵本可拿去参悟'
  },
  {
    id: 'yield', name: '弃劫保身',
    desc: '收势认输,劫云自散。',
    maxUses: 1,
    cost: '此劫必败;折损减半、不挂道伤'
  }
]

const BY_ID = new Map(TRIB_SKILLS.map((s) => [s.id, s]))

export function tribSkillDef(id: string): TribSkillDef | undefined {
  return BY_ID.get(id as TribSkillId)
}

export interface TribSkillCost {
  stone?: GNum
  wudao?: number
}

/** 招式报价(复用既有焚符/封韵价,不改价):焚符耗灵石、封韵耗道韵,其余免费 */
export function tribSkillCost(id: TribSkillId, major: number): TribSkillCost {
  if (id === 'burn_charm') return { stone: tribBurnStoneCost(major) }
  if (id === 'seal_wudao') return { wudao: tribSealWudaoCost(major) }
  return {}
}

export function sanitizeTribSkillId(v: unknown): TribSkillId {
  return typeof v === 'string' && BY_ID.has(v as TribSkillId) ? (v as TribSkillId) : 'endure'
}
