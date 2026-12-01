import type { StatMods } from '@/types'
import { PETS, petEffectiveQuality } from '@/data/pets'

// 灵兽合契(参考游戏 heChongRateData「合宠率」表的落地)。
//
// 参考游戏里「合宠」是把两只兽的血脉并到一处,成率写在一张**按品阶递降**的表里,
// 失败还会累积「再试更易成」的补偿。这里落成**合契**:以兽卵与灵石为礼,
// 替一只已收服的兽行合契之礼 ——
//   · 成率由这只兽**养成后的品阶**决定(品越高越难契,与参考表同向);
//   · 失败累积「契痕」,每道 +12pp,封顶 60pp —— 屡试终成,不会卡死;
//   · 成功得一枚**合契印记**,印记词条并入既有灵兽面板出口(petMods),单条 ≤4%,
//     与本体 + 神通合并后每键 ≤20%(与灵兽养成同一条红线)。
//
// 三条纪律:消耗只用既有两样(兽卵 PET_EGG_MATERIAL_ID、灵石);
// 印记词条**只并入 petMods 这一个出口**,绝不自己发加成;数值不另立曲线。

/** 合契印记上限(印记越高,词条越厚,到此为止) */
export const FUSE_MARK_MAX = 3
/** 契痕上限(失败补偿的封顶档) */
export const FUSE_SCAR_MAX = 3
/** 每道契痕抬升的成率(百分点) */
export const FUSE_SCAR_STEP = 0.12
/** 契痕补偿的封顶抬升 */
export const FUSE_SCAR_CAP = 0.6
/** 行一次合契之礼的兽卵数 */
export const FUSE_EGG_COST = 2
/** 行一次合契之礼的灵石倍数(以坊市价为基准,不另立物价) */
export const FUSE_STONE_MULT = 3

/** 基础成率:按**养成后的品阶**递降(一品的兽最易契成) */
export const FUSE_BASE_RATE: Record<number, number> = { 1: 0.85, 2: 0.6, 3: 0.35 }

/**
 * 合契印记词条(按印记层数)。
 * 单条 ≤4%:与本体 mods、神通词条合并后,每个属性键仍 ≤20%(见 auditFuse)。
 */
export const FUSE_MARKS: StatMods[] = [
  {},                                   // 0:未契
  { luck: 0.02 },                       // 1:一印
  { luck: 0.03, dropRate: 0.02 },       // 2:二印
  { luck: 0.04, dropRate: 0.02 }        // 3:三印(封顶)
]

export function fuseMarkMods(mark: number): StatMods {
  const m = Math.max(0, Math.min(FUSE_MARK_MAX, Math.floor(mark)))
  return FUSE_MARKS[m] ?? {}
}

/** 合契印记的释义(界面读它,不另写文案) */
export const FUSE_MARK_NOTES: string[] = [
  '未行合契之礼。',
  '一印在身:血脉稍凝,机缘略近。',
  '二印在身:血脉相融,所获渐丰。',
  '三印在身:血脉圆足,已至合契之极。'
]

/** 某只兽的合契基数(仅按品阶取,与养成的升格联动) */
export function fuseBaseRate(quality: number): number {
  return FUSE_BASE_RATE[Math.max(1, Math.min(3, Math.floor(quality)))] ?? 0.35
}

/** 该兽按养成档位算出的实际成率(不另立曲线,只把两档拼起来) */
export function fuseRateOf(id: string, rank = 0, scar = 0): number {
  const def = PETS.find((p) => p.id === id)
  if (!def) return 0
  const q = petEffectiveQuality(def, rank)
  const base = fuseBaseRate(q)
  const bonus = Math.min(FUSE_SCAR_CAP, Math.max(0, Math.floor(scar)) * FUSE_SCAR_STEP)
  return Math.min(1, base + bonus)
}
