import type { ElementId, LinggenProfile, SpiritRoot } from '@/types'
import type { RandomService } from '@/utils/random'
import { BASIC_ELEMENTS, ELEMENTS, SPECIAL_ELEMENTS } from '@/data/linggen'

// 灵根生成 —— 创角与转世共用(承原作 linggenGen)。
// 抽法:先定「几根」(1~5 加权),再从五行里不重样地取;小概率把其中一根
// 换成变异根;极小概率直接抽到混沌单根(万法母源)。

const COUNT_WEIGHTS = [
  { count: 1, weight: 12 },
  { count: 2, weight: 30 },
  { count: 3, weight: 34 },
  { count: 4, weight: 16 },
  { count: 5, weight: 8 }
]

/**
 * 根数修正(陡化):单一根最醇,五杂最驳。
 * 只定「多一根就多一分固定散功」的结构底价;杂度的另一层
 * (根数的调和摩擦 + 各根资质的质差)走 impurityOf/impurityFactor,
 * 两层相乘才是完整的根数代价 —— 质差只走摩擦通道,不进底价。
 */
const COUNT_FACTOR: Record<number, number> = { 1: 1.7, 2: 1.4, 3: 1.1, 4: 0.9, 5: 0.75 }

// ---------- 杂度:根数 × 质差 ----------
// 「杂」有两个维度,缺一不可:
//   ① 根数:灵气分走几条道,多一条就多一分扯皮(大头在 COUNT_FACTOR,杂度里再记一笔摩擦);
//   ② 质差:各根资质参差,强根压不住弱根、弱根拖累强根 —— 两根 95/45
//      比两根 70/70 更难调和(标准差大),这是 COUNT_FACTOR 看不见的杂。
// 杂度 impurity ∈ [0,1],同时喂三处:修炼倍率(impurityFactor)、突破基础率
// (impurityBreakthroughPenalty)、展示文案(杂度档,见 linggenAffinity)。
// 全部由 roots 现场派生,画像上不落字段 —— 旧档零迁移。

/** 根数在杂度里的权重:杂的大头是「根多」 */
export const IMPURITY_COUNT_W = 0.7
/** 质差在杂度里的权重:折一小档,避免资质正常波动就把人判死刑 */
export const IMPURITY_SPREAD_W = 0.3
/** 质差归一化分母:资质 40~100,理论标准差上限 30(半数 40 半数 100) */
export const IMPURITY_SPREAD_NORM = 30
/**
 * 变异根的质差缓解:变异是天生的道种异象,灵气自会绕开驳杂处汇聚。
 * 只缓解一半 —— 变异的奖励是那 ×1.2 倍率,不该连带把质差惩罚全免了;
 * 但不缓解的话,变异根随机替换进一副资质参差的牌面,稀有奖励会被质差吃掉。
 */
export const IMPURITY_MUTATION_SPREAD_RELIEF = 0.5
/** 杂度对修炼倍率的最大削减:满档杂 ×0.75,叠在 COUNT_FACTOR 之上。
 *  2026-10 复审(净耗时/小层):全 70 五杂 gm=0.72(linggen.spec 锁值),裸身通关 ≈108h,
 *  叠聚灵阵(×1.36)+ 灵脉主70副30(修速 +0.46)后等效 gm≈1.43、体感 ≈60h —— 长线放置目标内,维持 0.25。 */
export const IMPURITY_MULT_CAP = 0.25
/** 杂度对突破基础率的最大削减:满档杂 -0.5%,与既有突破词条同量级。
 *  复审实测五杂 m11 s8 失败税期望仅 ≈15 分/境(率 0.707 vs 单根 0.710),刻意做成「几乎无感」的第二通道,维持。 */
export const IMPURITY_BT_MAX = 0.005

/** 质差:各根资质的标准差 / 30,钳到 [0,1]。单根没有「根间差」,恒 0。 */
export function aptitudeSpreadOf(roots: readonly SpiritRoot[] | undefined): number {
  if (!roots || roots.length < 2) return 0
  const avg = roots.reduce((s, r) => s + r.aptitude, 0) / roots.length
  const variance = roots.reduce((s, r) => s + (r.aptitude - avg) ** 2, 0) / roots.length
  return Math.min(1, Math.sqrt(variance) / IMPURITY_SPREAD_NORM)
}

/** 杂度 [0,1]:根数占大头,质差折一小档;变异根的质差按比例缓解 */
export function impurityOf(roots: readonly SpiritRoot[] | undefined): number {
  if (!roots || roots.length === 0) return 0
  const countTerm = IMPURITY_COUNT_W * Math.min(1, (roots.length - 1) / 4)
  let spread = aptitudeSpreadOf(roots)
  if (roots.some((r) => ELEMENTS[r.element].special)) spread *= IMPURITY_MUTATION_SPREAD_RELIEF
  return Math.min(1, countTerm + IMPURITY_SPREAD_W * spread)
}

/** 修炼倍率惩罚:满档杂 ×0.75。纯单根(含混沌)杂度为 0,不吃惩罚 */
export function impurityFactor(impurity: number): number {
  return 1 - IMPURITY_MULT_CAP * Math.min(1, Math.max(0, impurity))
}

/** 突破基础率的杂度削减(绝对值,由突破结算从率里直接扣;
 *  钳制仍由突破侧的 [BT_RATE_FLOOR, BT_RATE_CEIL] 兜底,扣不穿地板) */
export function impurityBreakthroughPenalty(roots: readonly SpiritRoot[] | undefined): number {
  return IMPURITY_BT_MAX * impurityOf(roots)
}

/** 由 roots 现算成长倍率:单根质地 × 根数修正 × 杂度 × 变异奖励。
 *  混沌单根不走这里(生成时另有 ×1.5 的万法母源价)。 */
export function growthMultOf(roots: readonly SpiritRoot[]): number {
  const count = Math.max(1, roots.length)
  const avg = roots.reduce((s, r) => s + r.aptitude, 0) / count
  const mutation = roots.some((r) => ELEMENTS[r.element].special)
  return round2((avg / 60) * (COUNT_FACTOR[count] ?? 1) * impurityFactor(impurityOf(roots)) * (mutation ? 1.2 : 1))
}

const SPECIAL_CHANCE = 0.1
const CHAOS_CHANCE = 0.008
/** 转世天赋保底:每次转世给资质地板,避免越投越差不回头 */
export const APTITUDE_FLOOR_STEP = 3

function round2(v: number): number {
  return Math.round(v * 100) / 100
}

export function rollLinggen(rng: RandomService, aptitudeFloor = 0): LinggenProfile {
  if (rng.chance(CHAOS_CHANCE)) {
    const aptitude = Math.min(100, rng.int(85, 100) + aptitudeFloor)
    return { roots: [{ element: 'chaos', aptitude }], gradeName: '混沌灵根', growthMult: round2(1.6 * (aptitude / 60) * 1.5) }
  }

  const count = rng.weighted(COUNT_WEIGHTS, (x) => x.weight).count
  const elements = pickElements(rng, count)
  const roots: SpiritRoot[] = elements.map((element) => ({
    element,
    aptitude: Math.min(100, rng.int(40, 100) + aptitudeFloor)
  }))

  const hasSpecial = roots.some((r) => ELEMENTS[r.element].special)
  const avg = roots.reduce((s, r) => s + r.aptitude, 0) / roots.length
  const growthMult = growthMultOf(roots)
  return { roots, gradeName: gradeName(count, hasSpecial, avg), growthMult }
}

function pickElements(rng: RandomService, count: number): ElementId[] {
  const pool = [...BASIC_ELEMENTS]
  const out: ElementId[] = []
  for (let i = 0; i < count; i++) {
    const idx = rng.int(0, pool.length - 1)
    out.push(pool.splice(idx, 1)[0])
  }
  if (rng.chance(SPECIAL_CHANCE)) {
    const special = rng.weighted(SPECIAL_ELEMENTS, (el) => (el === 'light' || el === 'dark' ? 2 : 3))
    out[rng.int(0, out.length - 1)] = special
  }
  return out
}

/** 称号:天灵根/真灵根/伪灵根/杂灵根/变异灵根 —— 小说里最眼熟的那几个名字 */
function gradeName(count: number, hasSpecial: boolean, avgAptitude: number): string {
  if (hasSpecial) return '变异灵根'
  if (count === 1) return avgAptitude >= 80 ? '天灵根' : '异灵根'
  if (count === 2) return '真灵根'
  if (count === 3) return avgAptitude >= 70 ? '上灵根' : '伪灵根'
  return '杂灵根'
}

/** 兼容旧存档:把单灵根 id 补成一副画像。
 *  单根杂度恒为最低档(0),杂度相关数值全部由 roots 现场派生,旧档零迁移。 */
export function profileFromLegacy(id: string): LinggenProfile {
  const element = (BASIC_ELEMENTS.includes(id as ElementId) || ELEMENTS[id as ElementId]) ? (id as ElementId) : 'wood'
  return {
    roots: [{ element, aptitude: 70 }],
    gradeName: element === 'wood' ? '真灵根' : '异灵根',
    growthMult: 1.15
  }
}
