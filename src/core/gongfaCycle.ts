import type { CombatCycle, GongfaDef } from '@/types'
import {
  CYCLE_MAX_SLOTS, CYCLE_NI_DAMAGE_PCT, CYCLE_NI_MAX, CYCLE_NI_RECOIL_PCT,
  CYCLE_SHENG_MAX, CYCLE_SHENG_TAIL_PCT, elementOfGongfa, keOf, shengOf, type WuxingElement
} from '@/data/gongfaCycles'

// F-01 周天循环:只做「盘面顺序 → 层数」的纯结算。
// 输入是**功法 id**,不是技能对象 —— 存档只存顺序,元素与数值永远从当前数据表现算。
// 盘面在战斗开始时一次结算,战斗中不再重排;换位刷层这条捷径从一开始就不存在。

export type CycleLinkKind = 'sheng' | 'ke' | 'none'

export interface CycleLink {
  from: string
  to: string
  fromElement?: WuxingElement
  toElement?: WuxingElement
  kind: CycleLinkKind
}

export interface CycleResolution {
  /** 清洗后的盘面(去重、去未知、裁剪到容量) */
  order: string[]
  links: CycleLink[]
  sheng: number
  ni: number
  /** 相生链末端功法 id;没有相生链时为空 */
  tail?: string
  capacity: number
}

function cleanOrder(raw: unknown, capacity: number): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (!id || out.includes(id)) continue
    if (!elementOfGongfa(id)) continue // 非五行功法(雷/冰等)不进周天盘
    out.push(id)
    if (out.length >= capacity) break
  }
  return out
}

/**
 * 结算周天盘。
 * @param raw 存档里的顺序(可能是坏档:非数组、重复、旧功法 id)
 * @param capacity 当前境界允许的格数(3~5)
 * @param available 当前真正装备的功法 id;传入时盘面外的旧功法会被剔除
 */
export function resolveCycle(raw: unknown, capacity = CYCLE_MAX_SLOTS, available?: string[]): CycleResolution {
  const cap = Math.min(CYCLE_MAX_SLOTS, Math.max(1, Math.floor(capacity)))
  const allowed = available ? new Set(available) : null
  const base = cleanOrder(raw, cap)
  const order = allowed ? base.filter((id) => allowed.has(id)) : base

  const links: CycleLink[] = []
  let sheng = 0
  let ni = 0
  for (let i = 0; i < order.length - 1; i++) {
    const fromElement = elementOfGongfa(order[i])
    const toElement = elementOfGongfa(order[i + 1])
    let kind: CycleLinkKind = 'none'
    if (fromElement && toElement) {
      if (shengOf(fromElement) === toElement) {
        kind = 'sheng'
        sheng += 1
      } else if (keOf(fromElement) === toElement) {
        kind = 'ke'
        ni += 1
      }
    }
    links.push({ from: order[i], to: order[i + 1], fromElement, toElement, kind })
  }

  return {
    order,
    links,
    sheng: Math.min(CYCLE_SHENG_MAX, sheng),
    ni: Math.min(CYCLE_NI_MAX, ni),
    tail: sheng > 0 ? order[order.length - 1] : undefined,
    capacity: cap
  }
}

/**
 * 只给引擎用的最小结果;没有层数就返回 undefined,快照不挂字段(旧路径逐字不变)。
 * @param tailSkill 末端功法提供的招式名(主修才有);没有则只吃逆周天
 */
export function toCombatCycle(r: CycleResolution, tailSkill?: string): CombatCycle | undefined {
  if (r.sheng <= 0 && r.ni <= 0) return undefined
  return { sheng: r.sheng, ni: r.ni, ...(r.sheng > 0 && tailSkill ? { tail: tailSkill } : {}) }
}

/** 一次出手的伤害乘区:逆周天全局,相生只抬链末端技能 */
export function cycleDamageMult(cycle: CombatCycle | undefined, isSkill: boolean, skillName?: string): number {
  if (!cycle) return 1
  let mult = 1 + CYCLE_NI_DAMAGE_PCT * Math.min(CYCLE_NI_MAX, Math.max(0, cycle.ni))
  if (isSkill && cycle.tail && skillName === cycle.tail) {
    mult *= 1 + CYCLE_SHENG_TAIL_PCT * Math.min(CYCLE_SHENG_MAX, Math.max(0, cycle.sheng))
  }
  return mult
}

/** 开战反噬量:按最大气血 2%/层,保底留 1 血(反噬不致死) */
export function cycleRecoilLoss(cycle: CombatCycle | undefined, maxHp: number): number {
  if (!cycle || cycle.ni <= 0) return 0
  return Math.min(Math.max(0, maxHp - 1), maxHp * CYCLE_NI_RECOIL_PCT * Math.min(CYCLE_NI_MAX, cycle.ni))
}

/** 功法页/设置页的一句话预览 */
export function describeCycle(r: CycleResolution, nameOf: (id: string) => string = (id) => id): string {
  if (r.order.length < 2) return '盘面不足两格,尚不成链'
  const bits: string[] = []
  if (r.sheng > 0) {
    bits.push(`相生 ${r.sheng} 链(末端「${nameOf(r.tail ?? '')}」+${Math.round(CYCLE_SHENG_TAIL_PCT * r.sheng * 100)}%)`)
  }
  if (r.ni > 0) {
    bits.push(`逆周天 ${r.ni} 层(伤害 +${Math.round(CYCLE_NI_DAMAGE_PCT * r.ni * 100)}%,反噬 ${Math.round(CYCLE_NI_RECOIL_PCT * r.ni * 100)}%)`)
  }
  return bits.length ? bits.join(' · ') : '五行不成链,暂无增益'
}

/** UI 用:当前已装备功法里可入盘的那些(非五行功法不列) */
export function cycleCandidates(defs: GongfaDef[]): { id: string; name: string; element: WuxingElement }[] {
  const seen = new Set<string>()
  const out: { id: string; name: string; element: WuxingElement }[] = []
  for (const def of defs) {
    if (seen.has(def.id)) continue
    const e = elementOfGongfa(def.id)
    if (!e) continue
    seen.add(def.id)
    out.push({ id: def.id, name: def.name, element: e })
  }
  return out
}
