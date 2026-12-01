import type { StatKey } from '@/types'

// ============================================================
// 宝石谱:六种一色一性的嵌石。
//
// 数值纪律(长线 sink 的关键):
//   · lvl1 基数 GEM_BASE_VALUE = 0.015(疾风石为整数 1 点身法);
//   · 每级 ×GEM_GROWTH(1.6),lvl5 = 0.015×1.6⁴ ≈ 0.098(约一成),
//     高等级是「线性可感、对数难满」的那一档,不允许压过装备词条本身;
//   · 合成同级 GEM_COMBINE_NEED(3) 颗合 1 颗 —— lvl4→lvl5 折算要 81 颗
//     lvl1,后期灵石/材料之外再开一条长线消耗口。
// 所有属性键仍走 StatKey,战斗侧零新通道(经装备 mods 唯一出口进战)。
// ============================================================

export const GEM_MIN_LEVEL = 1
export const GEM_MAX_LEVEL = 5
/** 比例类宝石 lvl1 基数(1.5%) */
export const GEM_BASE_VALUE = 0.015
/** 每级成长:×1.6 */
export const GEM_GROWTH = 1.6
/** 疾风石 lvl1 基数(身法为绝对点数,不是比例) */
export const GEM_SPEED_BASE = 1
/** 合成:同级 3 合 1 */
export const GEM_COMBINE_NEED = 3
/** 打孔石头上限:每日 5 个(§5.7;会员加成的挂点留待 M6) */
export const GEM_DRILL_DAILY_LIMIT = 5
/** 宝石楼:每 3 层通关奖励 1 颗 2 级宝石(§5.7 / §11) */
export const GEM_TOWER_REWARD_INTERVAL = 3
export const GEM_TOWER_REWARD_LEVEL = 2

export interface GemDef {
  /** 品种 id(不含等级),如 gem_atk */
  id: string
  name: string
  /** 战斗属性键(全部在 StatKey 内) */
  key: StatKey
  /** 身法石为绝对点数,按整数取值;其余为比例值 */
  integer?: boolean
  desc: string
}

export const GEM_DEFS: GemDef[] = [
  { id: 'gem_atk', name: '破军石', key: 'attackPct', desc: '棱角如刃,嵌兵则攻势生芒。' },
  { id: 'gem_def', name: '玄甲石', key: 'defensePct', desc: '石理层叠如甲,护持周身。' },
  { id: 'gem_hp', name: '磐山石', key: 'hpPct', desc: '沉厚若山根,气血随之绵长。' },
  { id: 'gem_spd', name: '疾风石', key: 'speed', integer: true, desc: '石中有风不绝,身法轻疾。' },
  { id: 'gem_crit', name: '见隙石', key: 'critRate', desc: '光映敌隙,出手易中要害。' },
  { id: 'gem_acc', name: '追魂命石', key: 'accuracy', desc: '芒线锁魂,招不落空。' }
]

export function gemDef(id: string): GemDef | undefined {
  return GEM_DEFS.find((g) => g.id === id)
}

/** 某品种某等级的属性数值(比例类保留三位小数,身法石取整) */
export function gemValue(def: GemDef, level: number): number {
  const lvl = Math.min(GEM_MAX_LEVEL, Math.max(GEM_MIN_LEVEL, Math.floor(level)))
  if (def.integer) return Math.round(GEM_SPEED_BASE * GEM_GROWTH ** (lvl - 1))
  return Number((GEM_BASE_VALUE * GEM_GROWTH ** (lvl - 1)).toFixed(3))
}

/** 持有/孔槽用的完整宝石 id:gem_atk_lvl3 */
export function makeGemId(defId: string, level: number): string {
  return `${defId}_lvl${Math.floor(level)}`
}

export interface ParsedGemId { defId: string; level: number }

/**
 * 解析 + 白名单校验:品种必须在 GEM_DEFS、等级必须 1~5。
 * 持久化 sanitize 与孔槽自愈都走这里 —— 坏 id 一律视为 null,绝不带进战斗。
 */
export function parseGemId(gemId: unknown): ParsedGemId | null {
  if (typeof gemId !== 'string') return null
  const m = /^(gem_[a-z]+)_lvl(\d+)$/.exec(gemId)
  if (!m) return null
  const def = gemDef(m[1])
  const level = Number(m[2])
  if (!def) return null
  if (!Number.isInteger(level) || level < GEM_MIN_LEVEL || level > GEM_MAX_LEVEL) return null
  return { defId: def.id, level }
}

/** 宝石全名:破军石·三重(lvl3) */
export function gemFullName(gemId: string): string {
  const p = parseGemId(gemId)
  if (!p) return '异石'
  const cn = ['一', '二', '三', '四', '五'][p.level - 1]
  return `${gemDef(p.defId)!.name}·${cn}重`
}
