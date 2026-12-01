import type { EquipmentInstance } from '@/types'
import { affixDef } from '@/data/affixes'
import { SOUL_MARKS, soulMarkDef, soulMarkForAffixKey, type SoulMarkDef, type SoulMarkId } from '@/data/soulMarks'

// 魂印:装备词条「通洗」后的觉醒加成。
//
// 三条纪律:
//   · 觉醒判定与魂印归口都只此一处(soulAwakened / soulMarkOf),UI / sanitize / 装备 mods 全读它;
//   · 魂印按器物**最稀有那条词条**(权重最低)的 key 归口 —— 攻器得攻印,不错配;
//   · 加成通过 core/equipGen.equipmentMods 并入装备 mods 唯一出口,不新开注入路径。

/** 可觉醒魂印总览(界面提示口径;名单唯一取自数据表,不另抄一份) */
export function allSoulMarks(): readonly SoulMarkDef[] {
  return SOUL_MARKS
}

/** 最稀有词条(权重最低)的归口印:不看是否已通洗 —— 预览与觉醒共用同一选取口径 */
function rarestMarkOf(it: EquipmentInstance): SoulMarkId | undefined {
  if (it.affixes.length === 0) return undefined
  let best = 0
  let bestWeight = Infinity
  it.affixes.forEach((a, i) => {
    const w = affixDef(a.affixId).weight
    if (w < bestWeight) { bestWeight = w; best = i }
  })
  return soulMarkForAffixKey(affixDef(it.affixes[best].affixId).key)
}

/** 通洗前预览:该器通洗后将归口到哪个魂印(界面「通洗后觉醒 X」提示用) */
export function soulMarkPreviewOf(it: EquipmentInstance): SoulMarkId | undefined {
  return rarestMarkOf(it)
}

/** 已洗炼过的词条条数(界面进度读数用;washes 缺失按 0) */
export function soulWashedCount(it: EquipmentInstance): number {
  const w = it.washes ?? []
  return it.affixes.reduce((n, _, i) => n + ((w[i] ?? 0) >= 1 ? 1 : 0), 0)
}

/**
 * 是否「通洗」觉醒:每条词条都洗炼过 ≥1 次。
 * 无词条的器物恒为未觉醒(没有可洗之处)。
 */
export function soulAwakened(it: EquipmentInstance): boolean {
  if (it.affixes.length === 0) return false
  return soulWashedCount(it) === it.affixes.length
}

/** 魂印 id:未通洗则 undefined;通洗后取最稀有词条的归口印(与预览同一口径) */
export function soulMarkOf(it: EquipmentInstance): SoulMarkId | undefined {
  if (!soulAwakened(it)) return undefined
  return rarestMarkOf(it)
}

/** 魂印常驻加成:未觉醒返回空对象(并入装备 mods 唯一出口时零副作用) */
export function soulMarkModsOf(it: EquipmentInstance): Record<string, number> {
  const id = soulMarkOf(it)
  if (!id) return {}
  return { ...(soulMarkDef(id)?.mods ?? {}) }
}
