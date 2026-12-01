import { gn, type GNum } from '@/utils/gnum'
import {
  PET_LEVEL_MAX, PET_SKILLS, PET_SKILL_MOD_CAP, PET_STAR_MAX, PETS,
  petEffectiveQuality, petGrownRatio, petRankMaxOf, petSkillDef, petUnitRatio
} from '@/data/pets'
import { petPrice } from '@/data/petSource'
import type { PetDef, StatMods } from '@/types'

// 灵兽养成(修炼 / 进化 / 神通)。
//
// 纪律一:**复用而非重造** —— 成长曲线直接架在既有的「品阶折几成」体系上
//   (PET_UNIT_RATIO);消耗复用既有兽卵(PET_EGG_MATERIAL_ID)与灵石,
//   不引入第三种资源,也不新造第二套灵兽数值。
// 纪律二:**加成只有一个出口** —— 神通的词条与灵兽本体 mods 在
//   stores/player.petMods 里**同处合并**,最终走 metaProviderMods() 注入,
//   本模块只负责「给出词条」,绝不自己发加成。
// 纪律三:单条 ≤5%、任一属性键合成后 ≤20%(PET_SKILL_MOD_CAP),由 audit 兜底。

export interface PetGrowthCost {
  /** 兽卵(既有材料,高阶首领带出) */
  eggs: number
  /** 灵石 */
  stones: GNum
  /** 一句话说清这条消耗的来路 */
  note: string
}

/** 兽卵的换算基准:品阶越高,换血越费 */
function eggBase(def: PetDef): number {
  return Math.max(1, Math.min(3, Math.floor(def.quality)))
}

/** 修炼一层的消耗:一层一枚兽卵 + 灵石随层数递增(以坊市价为准,不另立物价) */
export function cultivateCost(def: PetDef, level: number): PetGrowthCost {
  const lv = Math.max(0, Math.min(PET_LEVEL_MAX - 1, Math.floor(level)))
  return {
    eggs: 1,
    stones: gn(petPrice(def) * (lv + 1)),
    note: `第 ${lv + 1} 层:静养一层,耗兽卵一枚、灵石随层递增`
  }
}

/** 进化一次的消耗:兽卵成倍 + 灵石(品阶越高越贵) */
export function evolveCost(def: PetDef, rank: number): PetGrowthCost {
  const times = Math.max(1, Math.floor(rank))
  return {
    eggs: eggBase(def) * 2 + 1,
    stones: gn(petPrice(def) * 2 * times),
    note: '以兽卵行换血之法:同种之意不散,形质方得升格'
  }
}

export type PetGrowthKind = 'level' | 'rank'

export interface PetGrowthStep {
  kind: PetGrowthKind
  cost: PetGrowthCost
  /** 完成后的档位 */
  nextLevel: number
  nextRank: number
}

/**
 * 下一档可走的养成路(先修炼满层,再谈进化)。
 * 修炼到顶即转进化 —— 面板只给一个「下一步」,不摆一排永远点不动的按钮。
 * 3 品兽无格可升(见 petRankMaxOf),故它到顶就是「已至化境」。
 */
export function nextGrowthStep(def: PetDef, rank = 0, level = 0): PetGrowthStep | undefined {
  const rankMax = petRankMaxOf(def)
  const r = Math.max(0, Math.min(rankMax, Math.floor(rank)))
  const lv = Math.max(0, Math.min(PET_LEVEL_MAX, Math.floor(level)))
  if (lv < PET_LEVEL_MAX) {
    return { kind: 'level', cost: cultivateCost(def, lv), nextLevel: lv + 1, nextRank: r }
  }
  if (r < rankMax) {
    return { kind: 'rank', cost: evolveCost(def, r + 1), nextLevel: lv, nextRank: r + 1 }
  }
  return undefined
}

/** 神通词条(只在装配时读;未装配返回空) */
export function petSkillMods(skillId: string | undefined | null): StatMods {
  return skillId ? (petSkillDef(skillId)?.mods ?? {}) : {}
}

/** 该兽能否学这条神通 —— 只在它自带的两条候选里选,不许跨兽偷学 */
export function canLearnSkill(def: PetDef, skillId: string): boolean {
  return def.skills.includes(skillId)
}

/** 面板读数:当前与下一档的折成比例(让玩家看见「进化真的变了什么」) */
export function growthView(def: PetDef, rank = 0, level = 0, stars = 0): {
  ratio: number; baseRatio: number; quality: number
} {
  return {
    ratio: petGrownRatio(def, rank, level, stars),
    baseRatio: petUnitRatio(def),
    quality: petEffectiveQuality(def, rank)
  }
}

/** 升星价目:灵魄按品阶 × 目标星级,灵石沿用坊市价(petPrice)逐星递增 */
export function petStarCostOf(def: PetDef, star: number): { essence: number; stones: number } | undefined {
  const cur = Math.max(0, Math.floor(Number(star) || 0))
  if (cur >= PET_STAR_MAX) return undefined
  const q = Math.max(1, Math.min(3, Math.floor(def.quality)))
  return {
    essence: q * (cur + 2),
    stones: petPrice(def) * (cur + 1)
  }
}

/** 任一属性键在「本体 + 神通」合并后的上限(长线红线:≤20%) */
export const PET_MERGED_MOD_CAP = 0.2

/**
 * 绝对值型词条(三维与身法),量纲不是百分比 —— 红线的 5%/20% 只管比例型词条,
 * 拿百分比的尺子去量 flat 值,只会逼出「改成 0.02 点攻击」这种没有意义的修补。
 */
const PET_ABS_MOD_KEYS = new Set(['attack', 'defense', 'maxHp', 'speed'])

/** 比例型词条取最大绝对幅度(绝对值型的 flat 词条不计入红线) */
function absMax(mods: StatMods): number {
  let m = 0
  for (const [k, v] of Object.entries(mods)) {
    if (PET_ABS_MOD_KEYS.has(k)) continue
    if (typeof v === 'number') m = Math.max(m, Math.abs(v))
  }
  return m
}

/**
 * 自审:会在 spec 里跑。
 * 漏一条候选神通、超一次红线、有一条曲线不升,构建就失败。
 */
export function auditPetTraining(): string[] {
  const problems: string[] = []
  const usedSkills = new Set<string>()

  for (const skill of PET_SKILLS) {
    if (absMax(skill.mods) > PET_SKILL_MOD_CAP + 1e-9) {
      problems.push(`${skill.name} 单条幅度 ${absMax(skill.mods)} 超过 ${PET_SKILL_MOD_CAP}`)
    }
  }

  for (const p of PETS) {
    if (!p.skills.length) { problems.push(`${p.name} 没有可学神通`); continue }
    // 本体 + 任一条神通,合并后每个属性键都不许越 20%
    for (const sid of p.skills) {
      const skill = petSkillDef(sid)
      if (!skill) { problems.push(`${p.name} 的神通 ${sid} 不在 PET_SKILLS`); continue }
      usedSkills.add(sid)
      const merged: Record<string, number> = {}
      for (const [k, v] of Object.entries(p.mods)) if (typeof v === 'number') merged[k] = Math.abs(v)
      for (const [k, v] of Object.entries(skill.mods)) {
        if (typeof v === 'number') merged[k] = (merged[k] ?? 0) + Math.abs(v)
      }
      for (const [k, v] of Object.entries(merged)) {
        if (PET_ABS_MOD_KEYS.has(k)) continue
        if (v > PET_MERGED_MOD_CAP + 1e-9) problems.push(`${p.name} 的 ${k} 合并后 ${v} 超过 ${PET_MERGED_MOD_CAP}`)
      }
    }
    // 成长曲线:逐层只升不降、逐格只升不降,且都不越 10 成;每升一格都要真的改变折算
    const rankMax = petRankMaxOf(p)
    for (let r = 0; r <= rankMax; r++) {
      for (let lv = 0; lv <= PET_LEVEL_MAX; lv++) {
        const ratio = petGrownRatio(p, r, lv)
        if (ratio > 1 + 1e-9) problems.push(`${p.name} 的折成比例在 ${r} 格 ${lv} 层超过 10 成`)
        if (lv > 0 && ratio < petGrownRatio(p, r, lv - 1) - 1e-9) {
          problems.push(`${p.name} 的折成比例在第 ${lv} 层回落`)
        }
        if (r > 0 && ratio <= petGrownRatio(p, r - 1, lv) + 1e-9) {
          problems.push(`${p.name} 的第 ${r} 格升格没有换来任何提升(白吞兽卵)`)
        }
      }
    }
  }
  for (const skill of PET_SKILLS) {
    if (!usedSkills.has(skill.id)) problems.push(`神通 ${skill.name} 没有任何灵兽可学`)
  }
  return problems
}
