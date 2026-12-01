import type { EquipmentInstance, StatMods, StatKey } from '@/types'
import { SOUL_TYPES, SOUL_SLOTS, soulGradeOfQuality, soulMods, type SoulInstance, type SoulTypeDef } from '@/data/souls'

// 凝炼:由装备的词条**方向**定器魂类型(不看数值大小)。

export interface SoulPreview {
  type: SoulTypeDef | null
  gradeRank: number
  scores: { def: SoulTypeDef; score: number }[]
}

function typeScore(mods: StatMods, def: SoulTypeDef): number {
  let sum = 0
  for (const k of def.judgeKeys) {
    const v = (mods as Record<string, number>)[k as StatKey]
    if (typeof v === 'number' && v > 0) sum += v
  }
  return sum
}

// 词条 id 与属性键的映射由 affixes 表决定;此处直接按 affix 的属性键求和
import { affixDef } from '@/data/affixes'

export function equipModsByKey(inst: EquipmentInstance): StatMods {
  const out: Record<string, number> = {}
  for (const a of inst.affixes) {
    const key = affixDef(a.affixId).key
    out[key] = (out[key] ?? 0) + a.value
  }
  return out as StatMods
}

export function previewSoul(inst: EquipmentInstance): SoulPreview {
  const mods = equipModsByKey(inst)
  const scores = SOUL_TYPES
    .map((def) => ({ def, score: typeScore(mods, def) }))
    .sort((a, b) => b.score - a.score)
  const top = scores[0]
  return {
    type: top && top.score > 0 ? top.def : null,
    gradeRank: soulGradeOfQuality(inst.qualityRank).rank,
    scores
  }
}

export function canRefine(inst: EquipmentInstance): boolean {
  return previewSoul(inst).type !== null
}

/** 凝出形意(纯函数);调用方负责销毁原器 */
export function refineSoul(inst: EquipmentInstance): SoulInstance | null {
  const p = previewSoul(inst)
  if (!p.type) return null
  return {
    uid: `soul_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    type: p.type.id,
    grade: p.gradeRank,
    fromName: inst.templateId
  }
}

/** 三槽位合计 */
export function soulsTotalMods(souls: SoulInstance[]): StatMods {
  const out: Record<string, number> = {}
  for (const s of souls) {
    for (const [k, v] of Object.entries(soulMods(s))) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out as StatMods
}

export { SOUL_SLOTS }
