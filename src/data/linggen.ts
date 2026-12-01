import type { ElementId, LinggenId } from '@/types'

// 灵根:修真小说的核心设定 —— 不是「抽一个属性」,而是「一副天生的牌面」。
// 五行根 + 变异根(风雷冰光暗) + 混沌,可单根天灵根,也可五杂灵根。
// 设计纪律(承原作 linggenAffinity 的红线):
//   ① 不做「灵根 → 天劫成功率 +X%」这类单指标直给,只做「解法通道」;
//   ② 多根不累加:特殊维度逐项取最大,广覆盖必然不深,天然取舍;
//   ③ 成长倍率走「单根质地 × 根数修正」,根越多越杂、倍率越低。

export interface ElementMeta {
  id: ElementId
  name: string
  char: string
  color: string
  special: boolean
}

export const ELEMENTS: Record<ElementId, ElementMeta> = {
  metal: { id: 'metal', name: '金', char: '金', color: '#d8c27a', special: false },
  wood: { id: 'wood', name: '木', char: '木', color: '#7fbf7f', special: false },
  water: { id: 'water', name: '水', char: '水', color: '#7aa8d8', special: false },
  fire: { id: 'fire', name: '火', char: '火', color: '#d87a7a', special: false },
  earth: { id: 'earth', name: '土', char: '土', color: '#b39a6b', special: false },
  wind: { id: 'wind', name: '风', char: '风', color: '#9ad8c2', special: true },
  thunder: { id: 'thunder', name: '雷', char: '雷', color: '#c2a8e8', special: true },
  ice: { id: 'ice', name: '冰', char: '冰', color: '#8fb8d8', special: true },
  light: { id: 'light', name: '光', char: '光', color: '#f0e0a0', special: true },
  dark: { id: 'dark', name: '暗', char: '暗', color: '#9a8fb0', special: true },
  chaos: { id: 'chaos', name: '混', char: '混', color: '#e8e8f5', special: true }
}

export const BASIC_ELEMENTS: ElementId[] = ['metal', 'wood', 'water', 'fire', 'earth']
export const SPECIAL_ELEMENTS: ElementId[] = ['wind', 'thunder', 'ice', 'light', 'dark']

/** 该元素面对哪种劫型时解锁解法通道;chaos 为 null 表示通吃 */
export type TribKind = 'thunder' | 'backflow' | 'soulrend' | 'ironbody' | 'heavy'

export interface TribulationRelief {
  /** 护体对「破盾类」劫的回拉比例(0=无效,1=完全无视) */
  shieldRestore: number
  /** 生机对「禁疗类」劫的回拉比例 */
  healRestore: number
  /** 「起手最痛」类劫的削减比例 */
  frontLoadEase: number
  /** 减伤额外折算多少渡劫减免 */
  reductionToResist: number
}

export const NO_RELIEF: TribulationRelief = { shieldRestore: 0, healRestore: 0, frontLoadEase: 0, reductionToResist: 0 }

export interface ElementAffinity {
  /** 同源功法的参悟权重倍率(倾向,非独占) */
  gongfaWeight: number
  /** 同源机缘的出现权重倍率 */
  fortuneWeight: number
  /** 在哪种劫型下解锁解法通道 */
  kind: TribKind | null
  relief: Partial<TribulationRelief>
  /** 牌面一句话(只描述倾向,不承诺数值) */
  tendency: string
}

export const ELEMENT_AFFINITY: Record<ElementId, ElementAffinity> = {
  metal: { gongfaWeight: 2.2, fortuneWeight: 2.5, kind: 'ironbody', relief: { shieldRestore: 0.5 }, tendency: '锋锐外显,剑器亲近你;铁躯钝压之下,护体灵光仍立得住' },
  wood: { gongfaWeight: 2.2, fortuneWeight: 2.5, kind: 'backflow', relief: { healRestore: 0.5 }, tendency: '生机绵长,草木丹方亲近你;灵气逆乱之中,生机不易断绝' },
  water: { gongfaWeight: 2.2, fortuneWeight: 2.5, kind: 'heavy', relief: { frontLoadEase: 0.35 }, tendency: '柔而不折,水行之法亲近你;重压当头,你懂得以柔卸力' },
  fire: { gongfaWeight: 2.2, fortuneWeight: 2.5, kind: 'soulrend', relief: { reductionToResist: 0.3 }, tendency: '气性刚烈,炎法亲近你;裂魂之下,你的攻势更能削去劫威' },
  earth: { gongfaWeight: 2.2, fortuneWeight: 2.5, kind: 'thunder', relief: { reductionToResist: 0.35 }, tendency: '厚重载物,土行之法亲近你;雷鸣加身,厚土可分担几分天罚' },
  wind: { gongfaWeight: 2.6, fortuneWeight: 2.8, kind: 'heavy', relief: { frontLoadEase: 0.4 }, tendency: '身法飘忽,风行之法亲近你;重压起手,你避得开最锋利的一击' },
  thunder: { gongfaWeight: 2.6, fortuneWeight: 2.8, kind: 'thunder', relief: { reductionToResist: 0.45 }, tendency: '同源引雷,雷法亲近你;天雷之下,你比旁人多懂几分雷性' },
  ice: { gongfaWeight: 2.6, fortuneWeight: 2.8, kind: 'backflow', relief: { healRestore: 0.4 }, tendency: '冰封灵台,冰法亲近你;灵气逆乱时,心神反而更定' },
  light: { gongfaWeight: 2.6, fortuneWeight: 2.8, kind: 'soulrend', relief: { reductionToResist: 0.3 }, tendency: '神魂光耀,光法亲近你;裂魂之劫难撼你的神台' },
  dark: { gongfaWeight: 2.6, fortuneWeight: 2.8, kind: 'ironbody', relief: { shieldRestore: 0.45 }, tendency: '幽微难测,暗法亲近你;钝压绵密,你自有一层看不见的遮护' },
  chaos: { gongfaWeight: 3.0, fortuneWeight: 3.2, kind: null, relief: { shieldRestore: 0.3, healRestore: 0.3, frontLoadEase: 0.22, reductionToResist: 0.22 }, tendency: '万法归一,诸道皆亲;五劫之下俱有一线生机,却无一门登峰造极' }
}

// ── 兼容层:把旧的「单一 LinggenId」映射到新的元素画像,避免旧存档/旧调用炸掉 ──
const LEGACY_MAP: Record<string, ElementId> = {
  metal: 'metal', wood: 'wood', water: 'water', fire: 'fire', earth: 'earth',
  wind: 'wind', thunder: 'thunder', chaos: 'chaos'
}

export function legacyElementOf(id: LinggenId | string): ElementId {
  return LEGACY_MAP[id] ?? 'wood'
}
