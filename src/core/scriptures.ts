import type { StatMods } from '@/types'
import type { GNum } from '@/utils/gnum'
import { stoneByTier } from './formulas'
import { SCRIPTURES, scriptureDef, type ScriptureDef } from '@/data/scriptures'
import { realmDef } from '@/data/realms'

// 藏书阁的**唯一出口**(纯函数)。
//
// 定位:典籍「能不能研读」「研读给什么」只在这里算一遍 —— 不碰 store,谁都能安全复用。
// 加成并入长线成长的唯一合并出口(见 core/metagrowth 的 metaProviderMods),
// 本模块只负责产出词条,**不自行注入 player**。

export interface StudyCheck {
  ok: boolean
  reason: string
}

/** 研读判定上下文(store 侧拼好后传入;core 只消费) */
export interface StudyCtx {
  major: number
  /** 已收集的典籍 id */
  owned: readonly string[]
  /** 已研读的典籍 id */
  studied: readonly string[]
}

/**
 * 誊抄价:以灵石尺度定价(唯一尺度 stoneByTier),卷次越高越贵。
 * 灵石统一走 stoneByTier,不另造第二套价格曲线。
 */
export function copyPriceOf(def: ScriptureDef): GNum {
  return stoneByTier(def.volume + 1, 5)
}

/**
 * 能否研读一部典籍:
 *   1. 须先收集到手;
 *   2. 须达到研读门槛境界;
 *   3. 若声明了前置典,须已研读之(逐层深入);
 *   4. 已研读的不再重复。
 */
export function studyCheck(def: ScriptureDef, ctx: StudyCtx): StudyCheck {
  if (!ctx.owned.includes(def.id)) return { ok: false, reason: '尚未收集此典' }
  if (ctx.studied.includes(def.id)) return { ok: false, reason: '此典已研读' }
  if (ctx.major < def.minMajor) return { ok: false, reason: `需 ${realmDef(def.minMajor).name}境方得研读` }
  if (def.prereq && !ctx.studied.includes(def.prereq)) {
    const pre = scriptureDef(def.prereq)
    return { ok: false, reason: `须先研读《${pre?.name ?? def.prereq}》` }
  }
  return { ok: true, reason: '' }
}

/** 按 id 研读一部典籍(未知 id 不炸):走 studyCheck 同一判定 */
export function studyScripture(id: string, ctx: StudyCtx): StudyCheck {
  const def = scriptureDef(id)
  if (!def) return { ok: false, reason: '无此典籍' }
  return studyCheck(def, ctx)
}

/**
 * 已研读典籍的**合计词条**:逐部取其 mods 相加。
 * 这是研读词条的唯一算法;结果并入 metaProviderMods 的合并出口。
 */
export function studiedModsOf(studied: readonly string[]): StatMods {
  const out: Record<string, number> = {}
  if (!Array.isArray(studied)) return out
  for (const id of studied) {
    const def = scriptureDef(id)
    if (!def) continue
    for (const [k, v] of Object.entries(def.mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/** 已研读中,尚有前置未读(理论上不该出现;供图鉴自检/界面排序) */
export function studyOrderViolations(studied: readonly string[]): string[] {
  const set = new Set(Array.isArray(studied) ? studied : [])
  return SCRIPTURES.filter((s) => set.has(s.id) && s.prereq && !set.has(s.prereq)).map((s) => s.id)
}
