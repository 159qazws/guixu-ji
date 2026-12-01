// 五行炼丹算法 —— 规格书 §9.3 / §22 与《01-复刻执行方案》§2.5 伪码照抄。
//
// 三条设计铁律(§9.3):
//  ① 无丹方:所有丹方公开,不设解锁门槛;
//  ② 药草由五行灵气构成:同一味丹可用不同药草炼出(判定看五行灵气需求,不看固定草 id);
//  ③ 相生相克提纯:木生火 → 火方纯度 = 主 + 辅×0.8;木克土 → 土方纯度 = 主×1.5;无关 → 不变。
//
// 提纯系数一律读 tables/wuxing.ts(WUXING_REFINE / SHENG / KE),本文件不另写数值。

import { KE, SHENG, WUXING_REFINE, type Wuxing } from '@/data/tables/wuxing'
import type { HerbReq, PillSpec } from '@/data/tables/pillsSpec'
import { herbDef } from '@/data/herbs'
import { TZ_OFFSET_MS } from './daily'

/** 纯度参照:纯度系数 = 提纯后纯度 / 此值(丹药效果 = 基础值 × 纯度系数,故永远小额) */
export const PURITY_REFERENCE = 100
/** 「不稳定」丹药的炼制失败率(§9.4:绛云丹/龟蛇丹/神行丹) */
export const UNSTABLE_FAIL_RATE = 0.35

export interface HerbLike {
  wuxing: Wuxing
  purity: number
}

/** 一味药草的持有条目(数量来自 inventory.materials) */
export interface HerbStack {
  id: string
  wuxing: Wuxing
  purity: number
  count: number
}

/** 一方(丹方里的一个五行灵气需求位)的配伍:用了哪些草、各几份 */
export type Pick = { id: string; count: number }
export type Assign = Record<number, Pick[]>

/**
 * 两味配伍提纯(§9.3「相生相克提纯」)。
 * 主 = a,辅 = b:
 *  · 木生火(a 生 b):火方纯度 = a.purity + b.purity × 0.8,结果归 b 之五行;
 *  · 木克土(a 克 b):被克方(a 克的那一方)纯度 = a.purity × 1.5,结果归 b 之五行;
 *  · 无关:纯度不变(= a.purity × 1.0),归 a 之五行。
 */
export function refine(a: HerbLike, b: HerbLike): HerbLike {
  if (SHENG[a.wuxing] === b.wuxing) {
    return { wuxing: b.wuxing, purity: a.purity + b.purity * WUXING_REFINE.shengKeepSecond }
  }
  if (KE[a.wuxing] === b.wuxing) {
    return { wuxing: b.wuxing, purity: a.purity * WUXING_REFINE.keKeepFirstMult }
  }
  return { wuxing: a.wuxing, purity: a.purity * WUXING_REFINE.unrelatedKeep }
}

/**
 * 多方配伍:同气则叠加,异气则取「相生相克提纯」中较优的一次配对。
 * 配伍本就是「把草放在最得利的位置上」——故同元素直接叠加,跨元素试两个方向取优,
 * 无关元素则保留纯度更高的一方(不无故损耗)。
 */
export function combine(a: HerbLike, b: HerbLike): HerbLike {
  if (a.wuxing === b.wuxing) return { wuxing: a.wuxing, purity: a.purity + b.purity }
  const ab = refine(a, b)
  const ba = refine(b, a)
  return ba.purity > ab.purity ? ba : ab
}

/** 从持有计数(材料账)构造药草条目 */
export function buildStacks(counts: Record<string, number>): HerbStack[] {
  const out: HerbStack[] = []
  for (const [id, n] of Object.entries(counts)) {
    const d = herbDef(id)
    if (!d || !Number.isFinite(n) || n <= 0) continue
    out.push({ id, wuxing: d.wuxing, purity: d.basePurity, count: Math.floor(n) })
  }
  return out
}

/** 按五行把丹方需求并成 { wuxing → { count, minPurity } }(同名多需求取最大纯度门槛) */
function aggregateNeed(recipe: PillSpec): Map<Wuxing, { count: number; minPurity: number }> {
  const need = new Map<Wuxing, { count: number; minPurity: number }>()
  for (const req of recipe.herbs) {
    const cur = need.get(req.wuxing)
    if (cur) {
      cur.count += req.count
      cur.minPurity = Math.max(cur.minPurity, req.minPurity)
    } else {
      need.set(req.wuxing, { count: req.count, minPurity: req.minPurity })
    }
  }
  return need
}

/**
 * 能否开炼:按**五行灵气需求**判定,而非固定草 id ——
 * 只要某一五行的合格药草(纯度 ≥ 门槛)总量够,就成(设计灵魂:同一丹可由不同草炼出)。
 */
export function canCook(herbs: HerbStack[], recipe: PillSpec): boolean {
  for (const [wuxing, need] of aggregateNeed(recipe)) {
    const have = herbs
      .filter((h) => h.wuxing === wuxing && h.purity >= need.minPurity)
      .reduce((s, h) => s + h.count, 0)
    if (have < need.count) return false
  }
  return true
}

/**
 * 自动配伍:逐位需求挑该五行合格草,纯度高的优先(同纯度按 id 定序,确定性)。
 * 无法满足任一位则返回 null。
 */
export function autoAssign(herbs: HerbStack[], recipe: PillSpec): Assign | null {
  const pool = herbs.map((h) => ({ ...h }))
  const assign: Assign = {}
  for (let i = 0; i < recipe.herbs.length; i++) {
    const req = recipe.herbs[i]
    let left = req.count
    const picks: Pick[] = []
    const candidates = pool
      .filter((h) => h.wuxing === req.wuxing && h.purity >= req.minPurity && h.count > 0)
      .sort((a, b) => b.purity - a.purity || (a.id < b.id ? -1 : 1))
    for (const c of candidates) {
      if (left <= 0) break
      const take = Math.min(left, c.count)
      if (take > 0) {
        picks.push({ id: c.id, count: take })
        c.count -= take
        left -= take
      }
    }
    if (left > 0) return null
    assign[i] = picks
  }
  return assign
}

/** 一方的平均纯度(按份数加权平均 —— 数量只负责凑够灵气,不虚增纯度) */
function slotPurity(picks: Pick[], herbs: HerbStack[]): number {
  let total = 0
  let units = 0
  for (const p of picks) {
    const h = herbs.find((x) => x.id === p.id)
    if (!h) continue
    total += h.purity * p.count
    units += p.count
  }
  return units > 0 ? total / units : 0
}

/** 把配伍折算成需要扣减的材料账 { id → count } */
export function picksToCost(assign: Assign): Record<string, number> {
  const cost: Record<string, number> = {}
  for (const picks of Object.values(assign)) {
    for (const p of picks) cost[p.id] = (cost[p.id] ?? 0) + p.count
  }
  return cost
}

/** 整方提纯:各方代表(五行 + 平均纯度)依次 combine,结果除以参照纯度即「纯度系数」 */
export function recipePurity(recipe: PillSpec, assign: Assign, herbs: HerbStack[]): number {
  const likes: HerbLike[] = recipe.herbs.map((req: HerbReq, i) => ({
    wuxing: req.wuxing,
    purity: slotPurity(assign[i] ?? [], herbs)
  }))
  if (!likes.length) return 0
  const folded = likes.reduce((acc, x) => combine(acc, x))
  return folded.purity / PURITY_REFERENCE
}

export interface CookOutcome {
  ok: boolean
  reason: string
  /** 纯度系数 */
  purity: number
  /** 丹药效果 = 基础值 × 纯度系数(失败则为空) */
  effect: Record<string, number>
  failed: boolean
  assignment: Assign
}

/** 出炉时的技艺介入:缺省即「无技艺」——旧调用与纯函数测试不受影响 */
export interface CookOpts {
  /** 配伍技艺带来的纯度倍率(默认 1) */
  purityMult?: number
  /** 不稳定丹失败率(默认读 UNSTABLE_FAIL_RATE;凝丹技艺由此往下削) */
  failRate?: number
}

/**
 * 出炉:丹药效果 = 基础值 × 纯度系数(§9.3)。
 * `rng` 缺省不掷骰(供 UI 预览);不稳定丹仅在传入 rng 时按 `opts.failRate` 判定。
 * `opts` 由 core/craft 依「配伍 / 凝丹」技艺等级注入,缺省即现状(向后兼容)。
 */
export function cook(
  recipe: PillSpec,
  herbs: HerbStack[],
  rng: () => number = () => 1,
  assignment?: Assign,
  opts: CookOpts = {}
): CookOutcome {
  const assign = assignment ?? autoAssign(herbs, recipe)
  if (!assign) return { ok: false, reason: '药草不足以配伍', purity: 0, effect: {}, failed: false, assignment: {} }
  const purity = recipePurity(recipe, assign, herbs) * (opts.purityMult ?? 1)
  const failed = recipe.stability === 'unstable' && rng() < (opts.failRate ?? UNSTABLE_FAIL_RATE)
  const effect: Record<string, number> = {}
  if (!failed) {
    for (const [k, v] of Object.entries(recipe.baseEffect)) effect[k] = v * purity
  }
  return {
    ok: true,
    reason: failed ? '炉火不稳,丹药炸裂' : '',
    purity,
    effect,
    failed,
    assignment: assign
  }
}

/**
 * 周 key(ISO 周,形如 `2026-W41`)。按周记账、跨周清零(§9.3 每周服用上限 3 次的刹车)。
 * 按北京时间取周界(整体前移 8h 后用 UTC getter 读),与全项目唯一日界同源,
 * 不随设备时区漂移。
 */
export function weekKey(now: number): string {
  const d = new Date(now + TZ_OFFSET_MS)
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dayNum = (date.getUTCDay() + 6) % 7 // 周一 = 0
  date.setUTCDate(date.getUTCDate() - dayNum + 3) // 本周的周四
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3)
  const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86400000))
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}
