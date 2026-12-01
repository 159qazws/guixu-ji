import type { GNum } from '@/utils/gnum'
import { gnValue } from '@/utils/gnum'
import { stoneByTier } from '@/core/formulas'
import {
  TRIB_BURN_RESTORE, TRIB_BURN_STONE_N, TRIB_SEAL_RESTORE,
  TRIB_SEAL_WUDAO_BASE, TRIB_SEAL_WUDAO_PER_MAJOR
} from './constants'

// 劫中抉择:渡劫前在突破面板上预置一条「接劫姿态」(standing order),
// 由 core/tribulation 在气血池首次跌破 0 的当波兑现 —— 全程同步,不弹中间态。
//
// 四条姿态互斥单选,每条都写死代价(与 data/tactics.ts 同一纪律):
// 没有代价的选择不是选择,是默认答案。

export type TribDecisionId = 'endure' | 'burn_charm' | 'yield' | 'seal_wudao'

export interface TribDecisionDef {
  id: TribDecisionId
  name: string
  /** 一句话姿态 */
  desc: string
  /** 取舍文案:必须显式写出代价 */
  cost: string
}

export const TRIB_DECISIONS: TribDecisionDef[] = [
  {
    id: 'endure', name: '硬扛',
    desc: '天威几分,受几分。',
    cost: '无代价,也无后手'
  },
  {
    id: 'burn_charm', name: '焚符强渡',
    desc: '符尽火起,把命从劫里捞回来一次。',
    cost: '致命一道焚符回池五成半,耗灵石按阶涨;符尽则命尽'
  },
  {
    id: 'yield', name: '弃劫保身',
    desc: '收势认输,劫云自散。',
    cost: '此劫必败;折损减半、不挂道伤,但劫中之法与你无缘'
  },
  {
    id: 'seal_wudao', name: '封韵续命',
    desc: '把攒下的道韵一把烧掉,换一口气。',
    cost: '致命一道封韵回池三成半,耗道韵随境界涨;这些韵本可拿去参悟'
  }
]

const BY_ID = new Map(TRIB_DECISIONS.map((d) => [d.id, d]))

export function tribDecisionDef(id: string): TribDecisionDef | undefined {
  return BY_ID.get(id as TribDecisionId)
}

/** 焚符价:stoneByTier(劫阶, n) —— 与坊市/秘境同一把尺。劫阶 = 要踏入的那一境 */
export function tribBurnStoneCost(major: number): GNum {
  return stoneByTier(major + 1, TRIB_BURN_STONE_N)
}

/** 封韵价:线性随境界涨,后期相对灵石便宜,但道韵与参悟争资源 */
export function tribSealWudaoCost(major: number): number {
  return TRIB_SEAL_WUDAO_BASE + TRIB_SEAL_WUDAO_PER_MAJOR * major
}

/**
 * 预置姿态 → 兑现读数。纯读数:只查余额,不扣任何东西。
 * restore 仅在焚符/封韵**当前付得起**时 >0;付不起则为 0——符没备够,就是没得烧。
 * 预览与结算调同一个函数:渡劫是同步一次性结算,余额中途不会变动,预检即成立。
 */
export interface ResolvedTribDecision {
  id: TribDecisionId | ''
  /** 致命当波一次性回池(0 = 不回池:硬扛/弃劫/付不起) */
  restore: number
  /** 现在付不付得起(endure/yield 恒 true) */
  affordable: boolean
  /** 焚符灵石价(仅 burn_charm 有) */
  stoneCost?: GNum
  /** 封韵道韵价(仅 seal_wudao 有) */
  wudaoCost?: number
}

export function resolveTribDecision(
  id: TribDecisionId | '', major: number,
  res: { spiritStone: GNum; wudao: number }
): ResolvedTribDecision {
  if (id === 'burn_charm') {
    const stoneCost = tribBurnStoneCost(major)
    const affordable = gnValue(res.spiritStone) >= gnValue(stoneCost)
    return { id, restore: affordable ? TRIB_BURN_RESTORE : 0, affordable, stoneCost }
  }
  if (id === 'seal_wudao') {
    const wudaoCost = tribSealWudaoCost(major)
    const affordable = res.wudao >= wudaoCost
    return { id, restore: affordable ? TRIB_SEAL_RESTORE : 0, affordable, wudaoCost }
  }
  // endure / yield / 未设:不回池,恒「可兑现」(yield 的兑现是收劫,不花钱)
  return { id, restore: 0, affordable: true }
}

/** 坏档自愈:只认注册表 id,其余归 ''(=硬扛,即旧行为) */
export function sanitizeTribDecision(v: unknown): TribDecisionId | '' {
  return typeof v === 'string' && BY_ID.has(v as TribDecisionId) ? (v as TribDecisionId) : ''
}
