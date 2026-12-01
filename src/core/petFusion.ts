import { gn, type GNum } from '@/utils/gnum'
import type { PetDef } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { petSkillDef, PETS } from '@/data/pets'
import { petPrice } from '@/data/petSource'
import {
  FUSE_EGG_COST, FUSE_MARK_MAX, FUSE_SCAR_MAX, FUSE_STONE_MULT,
  FUSE_MARKS, fuseRateOf
} from '@/data/petFusion'

// 灵兽合契的内核(成率 / 消耗 / 判定 / 自审)。
//
// 与 core/petTraining 同一条纪律:本模块**只算不改档** —— 扣料与改档由 store 做,
// 印记词条由 store 的 petMods 出口合并发放。这样成率与消耗只有一个出处,
// 面板预估与实发必然一致。

export interface FuseCost {
  eggs: number
  stones: GNum
  note: string
}

/**
 * 行一次合契之礼的礼单:兽卵固定 + 灵石按坊市价随品阶走。
 * 越高品的兽,礼越厚 —— 与成率递降同一方向,使「厚礼换薄成」不至于失衡。
 */
export function fuseCost(def: PetDef): FuseCost {
  return {
    eggs: FUSE_EGG_COST,
    stones: gn(petPrice(def) * FUSE_STONE_MULT),
    note: `以兽卵 ${FUSE_EGG_COST} 枚并灵石为礼,祈血脉相融`
  }
}

/** 面板预估成率(与实际判定**同一函数**,所见即所得) */
export function fusePreview(id: string, rank: number, scar: number): number {
  return fuseRateOf(id, rank, scar)
}

export interface FuseRoll {
  ok: boolean
  /** 是否契成 */
  success: boolean
  /** 判定用的成率(便于日志与面板对账) */
  rate: number
  /** 契成后的印记层数 */
  mark: number
  /** 失败后的契痕道数 */
  scar: number
  /** 是否因已至满印而被拦(未掷) */
  capped?: boolean
}

/**
 * 掷一次合契:纯判定,不改档不扣料(扣料由 store 先问后扣)。
 * 成:印记 +1,契痕清零;败:印记不动,契痕 +1(封顶)。已满印则直接拦回。
 */
export function rollFuse(
  id: string, rank: number, mark: number, scar: number, rng: RandomService = createRandom()
): FuseRoll {
  const m = Math.max(0, Math.min(FUSE_MARK_MAX, Math.floor(mark)))
  const s = Math.max(0, Math.min(FUSE_SCAR_MAX, Math.floor(scar)))
  if (m >= FUSE_MARK_MAX) {
    return { ok: false, success: false, rate: 0, mark: m, scar: s, capped: true }
  }
  const rate = fuseRateOf(id, rank, s)
  const success = rng.next() < rate
  return {
    ok: true,
    success,
    rate,
    mark: success ? m + 1 : m,
    scar: success ? 0 : Math.min(FUSE_SCAR_MAX, s + 1)
  }
}

/** 绝对值型词条不计入百分比红线(与 petTraining 同一口径) */
const ABS_KEYS = new Set(['attack', 'defense', 'maxHp', 'speed'])
const FUSE_MERGE_CAP = 0.2

/** 自审:会在 spec 里跑。任意兽「本体 + 任一条候选神通 + 满印」合并后,
 * 每个比例型属性键都不得越 20%。超一条即构建失败。
 */
export function auditFuse(): string[] {
  const problems: string[] = []
  const top = FUSE_MARKS[FUSE_MARK_MAX] ?? {}
  for (const p of PETS) {
    for (const sid of p.skills) {
      const skill = petSkillDef(sid)
      if (!skill) continue
      const merged: Record<string, number> = {}
      for (const src of [p.mods, skill.mods, top]) {
        for (const [k, v] of Object.entries(src)) {
          if (typeof v === 'number') merged[k] = (merged[k] ?? 0) + Math.abs(v)
        }
      }
      for (const [k, v] of Object.entries(merged)) {
        if (ABS_KEYS.has(k)) continue
        if (v > FUSE_MERGE_CAP + 1e-9) problems.push(`${p.name} 的 ${k} 在满印后合并为 ${v},超过 ${FUSE_MERGE_CAP}`)
      }
    }
  }
  // 成率必须随品阶递降、随契痕递增且在 [0,1] 内
  for (const p of PETS) {
    const r1 = fuseRateOf(p.id, 0, 0)
    if (r1 <= 0 || r1 > 1) problems.push(`${p.name} 的基础成率 ${r1} 越界`)
    if (fuseRateOf(p.id, 0, 3) < r1) problems.push(`${p.name} 的契痕补偿反而降低了成率`)
  }
  return problems
}
