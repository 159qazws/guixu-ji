// 敌方控制抗性表 —— 把data/tables/bosses.ts 的「五维控制抗性」(§22 每阶 ×1.25)
// 从**只被 spec 读的死数据**接进真实战斗判定。
//
// ── 为什么这张表必须存在(实测根因)────────────────────────────────────────
// `combat.makeEnemySnap` 此前**完全不填 `resists`** ⇒ 敌方五维抗性恒为 0 ⇒
// `combat.ts:281` 的 `value > resist` 恒真 ⇒ 眩晕/虚弱/魅惑/昏睡/禁法**对所有敌人必中**。
// 于是 BOSSES 表精心配的抗性曲线(散财童子全抗 50 → 天机守关者 195)从未进入任何一場战斗,
// 战斗深度被削成「谁的技能先按出来」。
//
// ── 数值口径:短板反推基准 + 可达性封顶 ───────────────────────────────────────
// boss 表的 resistTier(t)= 50×1.25^(t-1),放到 tier12 是 50×1.25^11 ≈ 4667。
// 但玩家侧 controlValue 序列(tables/skills.ts)是**写死**的 40/51/55/63/78/98,不随阶涨。
// 若照抄 boss 表,tier≥7 的抗性(>191)高过玩家最强控制(98)⇒ **控制彻底失效**,
// 五维设计反而变成一堵墙。
//
// 但也不能简单取 min(boss曲线, cap×0.8) —— 实测那样 t1~t5 会被cap 压成同一个 40.8,
// 五个阶的抗性一模一样,阶感消失(这正是本表第一版的实测失败)。
//
// 口径改为**两条线各自成立**,而不是把基准与短板绑在一起(绑在一起必然被cap 压平):
//   1. 基准线 base  = max(round(50×1.25^(t-1) × 0.55), 玩家该阶最强可达控制 + 1)
//      → 恒**大于**玩家最强控制 ⇒「随便拿一种控制去糊」永远控不住,
//        同时低阶按 boss 曲线真实爬升(t1 52 → t5 67 → t10 205),阶感保留。
//   2. 短板线 short = min(round(50×1.25^(t-1) × 0.55), 玩家该阶最强可达控制 × 0.9)
//      → 恒**小于**玩家最强控制 ⇒ 「选对类型 + 强度到位」一定控得住。
// 于是同一阶内:短板 < cap < 基准 ≤ 长板,四档分离,五维是真的决策,不是摆设。
//
// ⚠️ 第一版实测失败记录(留档,别回退):
//   - v1base = min(boss曲线, cap×0.8) ⇒ t1~t5 全被压成同一个 40.8,五阶抗性一模一样。
//   - v2 short 用「最弱可达控制 × 0.9」封顶 ⇒ 那个值恒为 40(轩辕剑 fromTier 3),
//     于是 t3~t12 的 base 又全被压成 65,十阶一个样。**短板必须锚在「最强可达控制」**,
//     因为抗性的意义是「你得练到那个强度才破得了」,不是「你现在就能破」。
//
// ── 偏科:五维不能是同一个数 ────────────────────────────────────────────────
// 若五维全等,玩家只有一个解(硬吃满抗性),「选对控制类型」这层设计不存在。
// 每种敌人按抗性画像分配**短板**(DEBUFF_BIAS),让「用什么控」成为决策。
// 画像由 enemy id 稳定散列决定 ⇒ 同一种怪恒定(不随机,离线/在线一致)。
//
// 目标(每一阶都必须同时成立,否则这层设计没意义):
//   短板 < 该阶可达最强控制   ⇒「选对类型」一定控得住
//   长板 > 该阶可达最强控制   ⇒「随便控」一定控不住

import type { ControlResists } from '@/types'
import {
  breakableResistKeysAtTier, controlValueCapByTier
} from './controlValueCap'

/** 短板占基准的比例:基准 ÷ SHORT_RATIO = 短板。 */
export const SHORT_RATIO = 0.55
/** 短板封顶:玩家该阶最强控制值 × 本系数。留 10% 余量 ⇒ 最强控制能过线。 */
export const SHORT_HEADROOM = 0.9
/** 长板占基准的比例:必须 > 短板很多,否则「选类型」没意义。 */
export const LONG_RATIO = 1.35

/**
 * 每阶抗性画像的**偏科方向**:哪种抗性偏高(短板在别处)。
 * 五维按固定顺序 [眩晕, 虚弱, 魅惑, 昏睡, 禁法] 下标取。
 */
const DEBUFF_BIAS = [
  [0, 3],// 眩晕高 / 禁法低
  [1, 4], // 虚弱高 / 禁法低
  [2, 0], // 魅惑高 / 眩晕低
  [3, 1], // 昏睡高 / 虚弱低
  [4, 2]  // 禁法高 / 魅惑低
] as const

const KEYS = ['眩晕', '虚弱', '魅惑', '昏睡', '禁法'] as const
type ResistKey = (typeof KEYS)[number]

/** 稳定散列(不依赖 Math.random,离线与在线必须一致) */
function stableHash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % DEBUFF_BIAS.length
}

/**
 * 该阶的**短板抗性**:玩家「选对控制类型 + 强度到位」时的实际门槛。
 * 恒小于该阶可达的最强 controlValue —— 否则五维设计当场失效。
 */
export function resistShortAt(tier: number): number {
  const cap = controlValueCapByTier(tier)
  if (cap <= 0) return 0
  const bossShort = bossCurveAt(tier) * SHORT_RATIO
  return Math.max(1, Math.min(Math.round(bossShort), Math.floor(cap * SHORT_HEADROOM)))
}

/**
 * 该阶的抗性基准值(= 短板 ÷ SHORT_RATIO 反推)。
 * 这样封顶时不会把五个阶压成同一个值:阶越高,基准越贴近「刚好能破」的线。
 */
export function resistBaseAt(tier: number): number {
  const cap = controlValueCapByTier(tier)
  if (cap <= 0) return 0
  // 恒高于玩家最强控制:基准这一档就是「强度/类型都不够位」的那档
  return Math.max(Math.round(bossCurveAt(tier) * SHORT_RATIO), cap + 1)
}

/** boss 表的抗性曲线(§22 每阶 ×1.25),这里是它的「基准档」读法。 */
function bossCurveAt(tier: number): number {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  return Math.round(50 * 1.25 ** (t - 1))
}

/**
 * 某种敌人的完整五维抗性。
 *
 * 三档:短板(玩家用对控制类型时的门槛)/ 基准 / 长板(随便控一定控不住的那一维)。
 * 首领整体更难破:基准与长板 ×BOSS_RESIST_MULT,但**短板不放大** ——
 * 否则首领会变成「无解」,五维设计就白做了(首领要更难,不是不可能)。
 */
export function resistsOf(enemyId: string, tier: number, isBoss: boolean): ControlResists {
  const base = resistBaseAt(tier)
  const short = resistShortAt(tier)
  const out: Record<ResistKey, number> = {
    眩晕: 0, 虚弱: 0, 魅惑: 0, 昏睡: 0, 禁法: 0
  }

  // 短板只允许落在玩家该阶**实际能破**的维度里 —— 否则那一维是死抗性(摆设)。
  // 可破维度不足 2 时不给长板:没有第二个可选维度时,「选类型」这层设计不存在,
  // 硬加长板只会把唯一可破的那维也堵死。
  const breakable = [...breakableResistKeysAtTier(tier)]
  const seed = stableHash(enemyId)
  const loKey: ResistKey | undefined = breakable.length > 0
    ? breakable[seed % breakable.length]
    : undefined
  const rest = KEYS.filter((k) => k !== loKey)
  const hiKey: ResistKey | undefined = breakable.length >= 2 && rest.length > 0
    ? rest[seed % rest.length]
    : undefined

  for (const k of KEYS) {
    if (k === loKey) out[k] = short
    else if (k === hiKey) out[k] = Math.round(base * LONG_RATIO * (isBoss ? BOSS_RESIST_MULT : 1))
    else out[k] = Math.round(base * (isBoss ? BOSS_RESIST_MULT : 1))
  }
  return out
}

/** 首领抗性高于同阶小怪:首领是「必须选对控制类型才能破」的门槛。 */
export const BOSS_RESIST_MULT = 1.25

/** 面板展示:抗性最高/最低的那一维(玩家据此选控制类型)。 */
export function resistExtremes(r: ControlResists): { weakest: ResistKey; strongest: ResistKey } {
  let weakest: ResistKey = '眩晕'
  let strongest: ResistKey = '眩晕'
  for (const k of KEYS) {
    if ((r[k] ?? 0) < (r[weakest] ?? 0)) weakest = k
    if ((r[k] ?? 0) > (r[strongest] ?? 0)) strongest = k
  }
  return { weakest, strongest }
}