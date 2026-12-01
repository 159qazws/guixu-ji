import type { ElementId, SpiritRoot } from '@/types'
import { ELEMENT_AFFINITY, ELEMENTS, NO_RELIEF, type TribKind, type TribulationRelief } from '@/data/linggen'
import { impurityOf } from './linggenGen'

// 灵根亲和:把「一副牌面」翻译成三条倾向 + 一条渡劫解法通道。
// 纯函数,不依赖 store —— 测试可直接喂 roots 数组。
//
// 合并纪律(承原作):逐项取**最大**而非累加。
// 五杂灵根覆盖 5 种元素,若累加必然成为唯一最优解;取最大后天然取舍:
//   单根天灵根:growthMult 高 + 一条深解法
//   五杂灵根  :growthMult 低 + 广覆盖但每条都不深

export function rootElements(roots: readonly SpiritRoot[] | undefined): ElementId[] {
  if (!roots?.length) return []
  return [...new Set(roots.map((r) => r.element))]
}

/**
 * 同源加权:元素在灵根中则给亲和倍率,否则 1(不惩罚、不独占)。
 *
 * 混沌是万法母源(`ELEMENT_AFFINITY.chaos`):牌面里有混沌根时,**任何元素**都按混沌
 * 那一条算。取最大而非叠加 —— 混沌单根只有一条,五杂也仍是「广而不深」。
 * 这条同时供功法与机缘两条通道使用,免得两个亲和在「混沌通吃」上各走各的。
 */
function affinityMult(element: ElementId | undefined, elements: readonly ElementId[], key: 'gongfaWeight' | 'fortuneWeight'): number {
  if (!element) return 1
  let best = 1
  if (elements.includes(element)) best = Math.max(best, ELEMENT_AFFINITY[element][key])
  if (elements.includes('chaos')) best = Math.max(best, ELEMENT_AFFINITY.chaos[key])
  return best
}

/** 功法参悟权重倍率:同源功法更容易参悟到 */
export function gongfaAffinity(element: ElementId | undefined, roots: readonly SpiritRoot[] | undefined): number {
  return affinityMult(element, rootElements(roots), 'gongfaWeight')
}

/**
 * 机缘出现权重倍率 —— 已接线。
 *
 * 抽际遇的权重在 `core/eventEngine.pickEvent` 里乘它(经 `eventWeight`),
 * 在线诸域走格子与离线代拍板共用同一处口径 —— 灵根不再只影响功法参悟。
 */
export function fortuneAffinity(element: ElementId | undefined, roots: readonly SpiritRoot[] | undefined): number {
  return affinityMult(element, rootElements(roots), 'fortuneWeight')
}

/**
 * 一场际遇按 `tags` 的机缘亲和:取其中元素标签的最大亲和(不叠加)。
 *
 * 际遇的 tags 里既有地形/主题(ghost / waterside / fortune…),也可能带元素
 * (water / fire…)。只有元素标签参与亲和;无元素标签、无灵根时一律 1,
 * 不惩罚也不改普通池的相对次序。
 */
export function fortuneAffinityOfTags(tags: readonly string[], roots: readonly SpiritRoot[] | undefined): number {
  let best = 1
  for (const tag of tags) {
    if (!(tag in ELEMENTS)) continue
    best = Math.max(best, fortuneAffinity(tag as ElementId, roots))
  }
  return best
}

/** 该牌面对此劫型解锁的解法通道:逐项取最大,多根只增覆盖不叠加深度 */
export function tribulationRelief(roots: readonly SpiritRoot[] | undefined, kind: TribKind): TribulationRelief {
  const elements = rootElements(roots)
  const out: TribulationRelief = { ...NO_RELIEF }
  for (const el of elements) {
    const aff = ELEMENT_AFFINITY[el]
    if (aff.kind !== null && aff.kind !== kind) continue
    const r = aff.relief
    out.shieldRestore = Math.max(out.shieldRestore, r.shieldRestore ?? 0)
    out.healRestore = Math.max(out.healRestore, r.healRestore ?? 0)
    out.frontLoadEase = Math.max(out.frontLoadEase, r.frontLoadEase ?? 0)
    out.reductionToResist = Math.max(out.reductionToResist, r.reductionToResist ?? 0)
  }
  return out
}

/** 灵根牌面的可读文案,供建号页与人物页展示 */
export function affinityLines(roots: readonly SpiritRoot[] | undefined): string[] {
  return rootElements(roots).map((el) => ELEMENT_AFFINITY[el].tendency)
}

/**
 * 机缘倾向一句话(供建号页/人物页):把「同源际遇更常找上门」这件事说出来。
 *
 * 不给倍率数字 —— 与 tendency 同一条纪律:只说方向,不承诺数值。
 * 混沌是万法母源,一句「诸道际遇」,不逐条列。
 */
export function fortuneLine(roots: readonly SpiritRoot[] | undefined): string {
  const els = rootElements(roots)
  if (!els.length) return ''
  if (els.includes('chaos')) return '机缘:诸道的际遇都更常找上门'
  return `机缘:${els.map((el) => `${ELEMENTS[el].name}系`).join('、')}际遇更常找上门`
}

export function rootsText(roots: readonly SpiritRoot[] | undefined): string {
  if (!roots?.length) return '—'
  return roots.map((r) => `${r.element}:${r.aptitude}`).join(' · ')
}

// 杂度档:供建号页与人物页的一句话评价。数值口径一律以 linggenGen 的杂度常量
// (impurityOf)为准,这里的阈值只管分档文案,不参与任何结算。
const IMPURITY_TIERS: ReadonlyArray<{ max: number; name: string; note: string }> = [
  { max: 0.001, name: '纯粹', note: '一缕灵气走到底,修炼最快,叩关也稳' },
  { max: 0.3, name: '微杂', note: '根里小有参差,修行略缓,无伤大雅' },
  { max: 0.55, name: '半杂', note: '灵气各行其是,修炼慢些,叩关也更险' },
  { max: 0.8, name: '驳杂', note: '多根相扰,修行迟、突破险,胜在路子宽' },
  { max: 1.01, name: '浑杂', note: '诸根打架,修行大缓、突破最险;广纳诸道、机缘也多,算是补偿' }
]

/** 杂度档:名字 + 一句影响说明(短句,不书面) */
export function impurityTier(roots: readonly SpiritRoot[] | undefined): { name: string; note: string } {
  const imp = impurityOf(roots)
  return IMPURITY_TIERS.find((t) => imp < t.max) ?? IMPURITY_TIERS[IMPURITY_TIERS.length - 1]
}

/** 杂度一句话:「杂度·驳杂:多根相扰,修行迟、突破险,胜在路子宽」 */
export function impurityLine(roots: readonly SpiritRoot[] | undefined): string {
  if (!roots?.length) return ''
  const t = impurityTier(roots)
  return `杂度·${t.name}:${t.note}`
}
