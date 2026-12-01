import type { QualityDef } from '@/types'

// 五档固定品质:下品→仙品。mult 是基础三维倍率,affixes 给词条条数带,
// fromTier/toTier 控制「什么样的境界掉得出什么品质」的窗口(境界阶 tier 1..12)。
//
// 配色 = 一条固定色阶(需求锁定):下品灰 / 中品绿 / 上品蓝 / 极品黄 / 仙品红。
// 越往后越刺眼 —— 扫一眼就能排出高低。
// 数值与窗口仅此一份,别处不得再抄第二套品质曲线。

export const QUALITIES: QualityDef[] = [
  { id: 'q1', name: '下品', rank: 1, mult: 1.0, affixes: [0, 1], fromTier: 1, toTier: 4, weight: 300, color: '#8a8a8a' },
  { id: 'q2', name: '中品', rank: 2, mult: 1.25, affixes: [1, 2], fromTier: 3, toTier: 7, weight: 200, color: '#55bb66' },
  { id: 'q3', name: '上品', rank: 3, mult: 1.55, affixes: [2, 3], fromTier: 5, toTier: 9, weight: 120, color: '#5b96d8' },
  { id: 'q4', name: '极品', rank: 4, mult: 1.9, affixes: [3, 4], fromTier: 7, toTier: 11, weight: 55, color: '#d8c05e' },
  { id: 'q5', name: '仙品', rank: 5, mult: 2.35, affixes: [4, 5], fromTier: 9, toTier: 12, weight: 12, color: '#e0524c' }
]

/** 最高品质档(仙品):签名门槛 / 顶阶角标等处复用同一常量,不写裸 5 */
export const QUALITY_MAX_RANK = QUALITIES.length

export function qualityByRank(rank: number): QualityDef {
  return QUALITIES[Math.min(Math.max(0, rank - 1), QUALITIES.length - 1)]
}

/** 色阶词:徽章上跟品名并排显示,让「灰/绿/蓝/黄/红」这条链一眼可读 */
const HUE_WORDS = ['灰', '绿', '蓝', '黄', '红']

export function qualityHue(rank: number): string {
  return HUE_WORDS[Math.min(Math.max(0, Math.round(rank) - 1), HUE_WORDS.length - 1)]
}

/**
 * 顶阶角标:仙品(rank5)给一枚「仙品」标记。
 * 签名是挂在器物实例上的另一套体系(见 EquipmentInstance.sign),不在此处。
 */
export function qualityMark(rank: number): string {
  return rank >= QUALITY_MAX_RANK ? '仙品' : ''
}
