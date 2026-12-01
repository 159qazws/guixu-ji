import type { StatMods, StatKey } from '@/types'

// 器魂形意:把一件装备**烧掉**,凝出它词条方向的「一缕形意」。
//
// 关键设计:**定型只看词条方向,不看数值大小** ——
// 凡品短剑与神品长剑,只要走的是「锋」这一路,凝出的都是锋魂,只是品阶不同。
// 数值刻意小于同名装备词条(形意残存,不是原样搬运)。
// 槽位只有 3,而类型有 6 —— 必舍其三,这是这个系统的全部张力。

export const SOUL_SLOTS = 3

export type SoulTypeId = 'beishui' | 'gangdun' | 'fanzhen' | 'lianji' | 'muze' | 'fengmang'

export interface SoulTypeDef {
  id: SoulTypeId
  name: string
  seal: string
  desc: string
  mods: StatMods
  /** 判定键:该类型的「方向」由此识别 */
  judgeKeys: StatKey[]
}

export const SOUL_TYPES: SoulTypeDef[] = [
  {
    id: 'fengmang', name: '锋魂', seal: '锋', desc: '锋锐之器所凝 —— 越高血越狠。',
    mods: { critRate: 0.04, damageBonus: 0.06 },
    judgeKeys: ['critRate', 'critDamage', 'damageBonus', 'armorPen']
  },
  {
    id: 'gangdun', name: '盾魂', seal: '盾', desc: '厚重之器所凝 —— 结盾更厚。',
    mods: { shieldPower: 0.09, damageReduction: 0.03 },
    judgeKeys: ['shieldPower', 'damageReduction', 'defensePct']
  },
  {
    id: 'fanzhen', name: '棘魂', seal: '棘', desc: '反击之器所凝 —— 挨打要还手。',
    mods: { counterRate: 0.1, counterDamage: 0.16 },
    judgeKeys: ['counterRate', 'counterDamage']
  },
  {
    id: 'lianji', name: '连魂', seal: '连', desc: '快兵所凝 —— 出手不断。',
    mods: { comboRate: 0.08, speed: 3 },
    judgeKeys: ['comboRate', 'speed']
  },
  {
    id: 'muze', name: '泽魂', seal: '泽', desc: '生机之器所凝 —— 越打越撑得住。',
    mods: { lifesteal: 0.03, regenPerRound: 0.012 },
    judgeKeys: ['lifesteal', 'regenPerRound']
  },
  {
    id: 'beishui', name: '背魂', seal: '背', desc: '绝境之器所凝 —— 越险越强。',
    mods: { executeThreshold: 0.04, damageBonus: 0.05 },
    judgeKeys: ['executeThreshold', 'damageBonus']
  }
]

export function soulTypeDef(id: string): SoulTypeDef | undefined {
  return SOUL_TYPES.find((s) => s.id === id)
}

export interface SoulGradeDef { rank: number; name: string; mult: number; color: string }

export const SOUL_GRADES: SoulGradeDef[] = [
  { rank: 0, name: '朦胧', mult: 1.0, color: '#857F70' },
  { rank: 1, name: '清晰', mult: 1.25, color: '#6E8B74' },
  { rank: 2, name: '凝实', mult: 1.5, color: '#4F7699' },
  { rank: 3, name: '通灵', mult: 1.75, color: '#7B5EA7' },
  { rank: 4, name: '显形', mult: 2.0, color: '#B07D2B' },
  { rank: 5, name: '化真', mult: 2.3, color: '#C9A227' }
]

/** 品质阶 → 器魂品阶(最高阶与最低阶的倍率差远小于装备品质差) */
export function soulGradeOfQuality(qualityRank: number): SoulGradeDef {
  const table = [0, 0, 1, 2, 3, 4, 5, 5, 5]
  const idx = Math.max(0, Math.min(8, qualityRank))
  return SOUL_GRADES[table[idx] ?? 0]
}

export function soulGradeDef(rank: number): SoulGradeDef {
  return SOUL_GRADES[Math.max(0, Math.min(SOUL_GRADES.length - 1, rank))]
}

export interface SoulInstance { uid: string; type: SoulTypeId; grade: number; fromName: string }

/** 器魂词条 = 类型基础 × 阶倍率 */
export function soulMods(soul: SoulInstance): StatMods {
  const def = soulTypeDef(soul.type)
  if (!def) return {}
  const mult = soulGradeDef(soul.grade).mult
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(def.mods)) out[k] = (v as number) * mult
  return out as StatMods
}

export function soulName(soul: SoulInstance): string {
  return `${soulGradeDef(soul.grade).name}·${soulTypeDef(soul.type)?.name ?? '无形'}`
}
