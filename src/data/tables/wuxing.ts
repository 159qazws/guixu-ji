// 五行相生相克矩阵与提纯系数 —— 规格书 §9.3 / §19「24_wuxing.json」1:1 照抄。
// 五行炼丹是全作最原创的系统,提纯系数决定炼丹深度。

export type Wuxing = '金' | '木' | '水' | '火' | '土'

/** 五行枚举顺序(展示与遍历用) */
export const WUXING: readonly Wuxing[] = ['金', '木', '水', '火', '土']

/** 相生环:木→火→土→金→水→木(§9.3) */
export const SHENG: Record<Wuxing, Wuxing> = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' }

/** 相克环:木克土、土克水、水克火、火克金、金克木(§9.3) */
export const KE: Record<Wuxing, Wuxing> = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' }

/** 提纯系数(规格书 §9.3/§19):
 *  · 相生(木生火):被生方纯度 = 主 + 辅 × shengKeepSecond(0.8)
 *  · 相克(木克土):被克方纯度 = 主 × keKeepFirstMult(1.5)
 *  · 无关:纯度不变(规格书 §22 补齐的 third 值 1.0) */
export const WUXING_REFINE = {
  shengKeepSecond: 0.8,
  keKeepFirstMult: 1.5,
  unrelatedKeep: 1.0
} as const

export interface HerbLike {
  wuxing: Wuxing
  purity: number
}

/**
 * 两味配伍提纯(规格书 §9.3「相生相克提纯」)。
 * 主 = 第一味(a),辅 = 第二味(b);返回提纯后的「方」与纯度。
 * 规格书 §9.3 原文:木生火 → 火方纯度 = 主 + 辅×0.8;木克土 → 土方纯度 = 主×1.5。
 * (文档 01 §2.5 伪码把相克结果写作「以克方为主」,此处以规格书正文为准。)
 */
export function refinePurity(a: HerbLike, b: HerbLike): HerbLike {
  if (SHENG[a.wuxing] === b.wuxing) {
    return { wuxing: b.wuxing, purity: a.purity + b.purity * WUXING_REFINE.shengKeepSecond }
  }
  if (KE[a.wuxing] === b.wuxing) {
    return { wuxing: b.wuxing, purity: a.purity * WUXING_REFINE.keKeepFirstMult }
  }
  return { wuxing: a.wuxing, purity: a.purity * WUXING_REFINE.unrelatedKeep }
}
