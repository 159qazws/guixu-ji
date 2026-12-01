import type { ElementId } from '@/types'
import { GONGFA } from './gongfa'

/** 周天只认五行;风/雷/冰/光/暗/混沌不进盘 */
export type WuxingElement = 'metal' | 'wood' | 'water' | 'fire' | 'earth'

const WUXING: WuxingElement[] = ['metal', 'wood', 'water', 'fire', 'earth']
function isWuxing(e: ElementId | undefined): e is WuxingElement {
  return !!e && (WUXING as string[]).includes(e)
}

// F-01 周天循环:五行表与相生/相克关系。
//
// 只补「元素」这一个字段,不改任何功法数值:
//   · 40 部功法(含 6 部秘典)全部映射,spec 遍历 GONGFA 防漏;
//   · 战斗只消费 core/gongfaCycle 的层数,不读 store;
//   · 相生:木→火→土→金→水→木;相克:木→土→水→火→金→木。
//
// 为什么单独一张表而不是逐条改 gongfa:
//   现有 GONGFA 条目里只有 7 部手写了 element,其余靠默认;一次性补 33 行容易看漏,
//   而集中表可以被一条测试完整覆盖,漏一个就红。

export const CYCLE_MIN_SLOTS = 3
export const CYCLE_MAX_SLOTS = 5

/** 相生增益:链末端技能 +8%/层(最多 3 层) */
export const CYCLE_SHENG_TAIL_PCT = 0.08
export const CYCLE_SHENG_MAX = 3
/** 逆周天:全体伤害 +15%/层(最多 2 层),开战反噬最大气血 2%/层 */
export const CYCLE_NI_DAMAGE_PCT = 0.15
export const CYCLE_NI_MAX = 2
export const CYCLE_NI_RECOIL_PCT = 0.02

export const ELEMENT_LABELS: Record<WuxingElement, string> = {
  metal: '金',
  wood: '木',
  water: '水',
  fire: '火',
  earth: '土'
}

/** 相生(生我者 → 我生者) */
const SHENG_NEXT: Record<WuxingElement, WuxingElement> = {
  wood: 'fire',
  fire: 'earth',
  earth: 'metal',
  metal: 'water',
  water: 'wood'
}

/** 相克(我克者) */
const KE_NEXT: Record<WuxingElement, WuxingElement> = {
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
  metal: 'wood'
}

export function shengOf(e: WuxingElement): WuxingElement {
  return SHENG_NEXT[e]
}
export function keOf(e: WuxingElement): WuxingElement {
  return KE_NEXT[e]
}

/**
 * 功法元素表。手写的 element 若存在,以 GONGFA 为准;这里补齐所有缺省项。
 * 元素是叙事取向(剑走金、潮走水、烬走火),不是数值强弱 —— 同元素不等于同强度。
 */
export const GONGFA_ELEMENTS: Record<string, WuxingElement> = {
  // 入门
  gf_duanchao: 'water', gf_shixing: 'earth', gf_jinliu: 'fire', gf_cangshi: 'earth',
  gf_zhuiying: 'wood', gf_naxi: 'water', gf_shibi: 'earth', gf_xijin: 'metal',
  gf_shixu: 'wood',
  // 中乘
  gf_ranhai: 'fire', gf_lingchao: 'water', gf_kuangshi: 'earth', gf_poluo: 'metal',
  gf_wangyou: 'wood', gf_wanshi: 'earth', gf_kurong: 'wood', gf_taxi: 'wood',
  gf_jinqi: 'metal', gf_lianhuan: 'metal',
  // 上乘
  gf_yinting: 'metal', gf_hansha: 'water', gf_xuanji: 'earth', gf_jinmie: 'fire',
  gf_fuyou: 'wood', gf_kouguan: 'metal', gf_nishui: 'water', gf_shicha: 'wood',
  gf_zhenmai: 'earth',
  // 大乘
  gf_xuan: 'water', gf_zhenhuang: 'earth', gf_guixu: 'water', gf_wuduan: 'metal',
  gf_zhuixing: 'fire', gf_fanzhen: 'metal',
  // 秘典
  gf_wangdu: 'water', gf_zhenhun: 'earth', gf_tongyou: 'wood', gf_zhuini: 'water',
  gf_zhanlv: 'metal', gf_niying: 'wood'
}

/** 技能名 → 归属功法元素。同一技能名只归一部功法;未收录(法宝/技能书)返回 undefined */
const SKILL_ELEMENT: Record<string, WuxingElement> = (() => {
  const out: Record<string, WuxingElement> = {}
  for (const def of GONGFA) {
    // 功法自带的 element 可能是雷/冰等非五行;周天盘只认五行表,非五行一律回落到映射值
    const e = isWuxing(def.element) ? def.element : GONGFA_ELEMENTS[def.id]
    if (!isWuxing(e)) continue
    if (def.skill) out[def.skill.name] = e
    if (def.mystic) out[def.mystic.skill.name] = e
  }
  return out
})()

export function elementOfGongfa(id: string): WuxingElement | undefined {
  const def = GONGFA.find((g) => g.id === id)
  const actual = def?.element
  const e = isWuxing(actual) ? actual : GONGFA_ELEMENTS[id]
  return isWuxing(e) ? e : undefined
}

export function elementOfSkill(skillName: string): WuxingElement | undefined {
  return SKILL_ELEMENT[skillName]
}

export function elementLabel(e: WuxingElement | undefined): string {
  return e ? ELEMENT_LABELS[e] : '—'
}

/**
 * 周天盘槽位:炼气~筑基 3 格;金丹~元婴 4 格;化神及以上 5 格。
 * 只影响盘面长度,不给额外数值 —— 格子多了,能凑出的链才多。
 */
export function cycleCapacity(major: number): number {
  if (major >= 4) return CYCLE_MAX_SLOTS
  if (major >= 2) return 4
  return CYCLE_MIN_SLOTS
}
