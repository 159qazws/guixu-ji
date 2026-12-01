// 功法修习:把「点一下就升一层」改成「投入时间去参悟」。
//
// 三件事在这里统一口径,UI 与本模块之外的任何地方都不许自己再算一遍:
//   ① 灵根亲和 —— 同源功法更容易参悟(data/linggen 的 gongfaWeight 终于被用上)
//   ② 耗时    —— 品级 × 层次 × 亲和
//   ③ 道韵价  —— 品级 × 层次 × 亲和
//
// 设计取舍:**不给「异源功法」上惩罚性重罚**。灵根是 1~5 根,根越多越杂,
// 谁都不可能命中所有元素;若异源就重罚,等于把「灵根决定你能修什么」变成硬门禁,
// 与「师承只给方向、不封构筑」的既有原则冲突。所以:同源是**加速**,
// 异源只是**不加速**(倍率 1.0),玩家永远能修任何功法,只是快慢不同。

import type { GongfaDef } from '@/types'
import { gongfaAffinity } from '@/core/linggenAffinity'
import type { SpiritRoot } from '@/types'
import { GONGFA_UP_COST_BASE } from '@/data/constants'

/** 参悟一层的基础耗时(秒)。品级越高、层数越深,越费时。 */
export const STUDY_BASE_SEC = 90

/** 亲和读数的三档:同源 / 中性 / 无主(未标元素的功法) */
export type AffinityKind = 'aligned' | 'neutral' | 'unaligned'

export interface StudyAffinity {
  kind: AffinityKind
  /** 耗时/道韵的倍率:<1 更快更省;=1 基准;>1 更慢更贵 */
  mult: number
  label: string
  detail: string
}

/**
 * 亲和倍率。
 *
 * `gongfaAffinity()` 返回的是「权重倍率」(同源 2.2~3.0,否则 1.0),
 * 这里把它折成**修习效率**:权重越高,耗时与道韵越低。
 *   aff = 1.0 → mult 1.00(异源或无根)
 *   aff = 2.2 → mult 0.72
 *   aff = 3.0 → mult 0.64(混沌灵根万法皆亲)
 * 下界锁 0.6,免得高权重叠出「几乎瞬时」。
 */
export function studyAffinity(def: GongfaDef, roots: readonly SpiritRoot[] | undefined): StudyAffinity {
  // 未标元素的功法:不做区分。它本来就没有属性倾向,罚它反而让冷门功法更冷。
  if (!def.element) {
    return { kind: 'neutral', mult: 1, label: '无属性', detail: '此法不系于五行,灵根不助亦不阻。' }
  }
  const aff = gongfaAffinity(def.element, roots)
  if (aff <= 1) {
    return {
      kind: 'unaligned', mult: 1,
      label: '异源',
      detail: '此法与你灵根不同源 —— 修得,但灵根不助你。'
    }
  }
  const mult = Math.max(0.6, 1 / Math.sqrt(aff) * 1.06)
  return {
    kind: 'aligned', mult: +mult.toFixed(3),
    label: '同源',
    detail: '此法与你灵根同源,参悟事半功倍。'
  }
}

/** 参悟一层所需秒数(向上取整,至少 1 秒) */
export function studySeconds(def: GongfaDef, level: number, roots: readonly SpiritRoot[] | undefined): number {
  const aff = studyAffinity(def, roots).mult
  // 基础随品级与层数增长;1.35 比道韵价的 1.45 温和,免得高层动辄数小时
  const raw = STUDY_BASE_SEC * (1 + 0.8 * def.quality) * 1.35 ** Math.max(0, level)
  return Math.max(1, Math.ceil(raw * aff))
}

/** 参悟一层所需道韵(与原 gongfaUpCost 同底数,再多乘一个亲和折扣) */
export function studyCost(def: GongfaDef, level: number, roots: readonly SpiritRoot[] | undefined): number {
  const aff = studyAffinity(def, roots).mult
  const base = GONGFA_UP_COST_BASE * (1 + 0.6 * def.quality) * 1.45 ** Math.max(0, level)
  return Math.max(1, Math.ceil(base * aff))
}

/** 一次参悟的完整报价 —— UI 只读这个结构,不自己算 */
export interface StudyQuote {
  gongfaId: string
  name: string
  /** 这一层修完会到第几层 */
  toLevel: number
  seconds: number
  cost: number
  affinity: StudyAffinity
  /** 不能修的原因;空串表示可修 */
  reason: string
}

export interface StudyInput {
  def: GongfaDef | undefined
  level: number
  wudao: number
  roots: readonly SpiritRoot[] | undefined
  /** 是否已在修习别的功法 */
  busy: boolean
}

export function quoteStudy(input: StudyInput): StudyQuote | null {
  const { def, level, wudao, roots, busy } = input
  if (!def) return null
  const toLevel = level + 1
  const seconds = studySeconds(def, level, roots)
  const cost = studyCost(def, level, roots)
  const affinity = studyAffinity(def, roots)

  let reason = ''
  if (level >= def.maxLevel) reason = '已至圆满,只待悟道'
  else if (busy) reason = '另有功法在参悟'
  else if (wudao < cost) reason = `道韵不足(需 ${cost})`

  return { gongfaId: def.id, name: def.name, toLevel, seconds, cost, affinity, reason }
}

/** 中断参悟时按已投入时间返还道韵(不没收已花的钱) */
export function refundOnInterrupt(cost: number, elapsedSec: number, needSec: number): number {
  if (needSec <= 0) return cost
  const done = Math.max(0, Math.min(1, elapsedSec / needSec))
  // 已投入的部分按比例返还;四舍五入到整数,不会出现负返还
  return Math.max(0, Math.min(cost, Math.round(cost * (1 - done))))
}

/** 参悟进度 0~1 */
export function studyProgress(elapsedSec: number, needSec: number): number {
  if (needSec <= 0) return 1
  return Math.max(0, Math.min(1, elapsedSec / needSec))
}
