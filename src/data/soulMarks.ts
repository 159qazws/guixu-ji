// 魂印表(借鉴参考游戏「魂卡洗炼满后觉醒魂印」的机制,只提炼机制不搬数值)。
//
// 一件装备的全部词条各洗炼过 ≥1 次(「通洗」)后觉醒魂印,给该件一条常驻加成。
// 魂印按器物**最稀有那条词条**(权重最低)的归口类选出 —— 于是魂印读起来
// 与器物的「脾气」一致:破军器觉醒破军印,不出现攻器得守印的错配。
//
// 加成幅度刻意压小(≤0.06 / 条),只作「洗炼到底」的回味,不构成新的成长主径。
// 魂印的 mods 最终并入 equipGen.equipmentMods 的**唯一出口**,不新开注入路径。

/** 魂印归口类:把 26 条词条的 key 归并到 6 类「脾气」。 */
export type SoulMarkId = 'sm_atk' | 'sm_def' | 'sm_hp' | 'sm_crit' | 'sm_aegis' | 'sm_luck'

export interface SoulMarkDef {
  id: SoulMarkId
  name: string
  /** 一句话作用 */
  desc: string
  /** 常驻加成(并入装备 mods 唯一出口) */
  mods: Record<string, number>
}

export const SOUL_MARKS: SoulMarkDef[] = [
  { id: 'sm_atk', name: '破军魂印', desc: '攻击向:攻伐愈烈', mods: { attackPct: 0.05, critDamage: 0.05 } },
  { id: 'sm_def', name: '玄甲魂印', desc: '守御向:坚逾金石', mods: { defensePct: 0.05, damageReduction: 0.02 } },
  { id: 'sm_hp', name: '磐石魂印', desc: '气血向:绵续不绝', mods: { hpPct: 0.06 } },
  { id: 'sm_crit', name: '见隙魂印', desc: '机变向:一击见隙', mods: { critRate: 0.03, critDamage: 0.08 } },
  { id: 'sm_aegis', name: '守御魂印', desc: '免伤向:灵光护体', mods: { damageReduction: 0.03, shieldPower: 0.05 } },
  { id: 'sm_luck', name: '天机魂印', desc: '机缘向:福缘自至', mods: { luck: 0.03, dropRate: 0.03 } }
]

const BY_ID = new Map(SOUL_MARKS.map((m) => [m.id, m]))

export function soulMarkDef(id: string): SoulMarkDef | undefined {
  return BY_ID.get(id as SoulMarkId)
}

/** 坏档/非法 id 自愈:只认注册表 */
export function sanitizeSoulMarkId(v: unknown): SoulMarkId | '' {
  return typeof v === 'string' && BY_ID.has(v as SoulMarkId) ? (v as SoulMarkId) : ''
}

/**
 * 词条 key → 归口魂印。未列出的 key 一律落「天机魂印」(辅助/机缘一类兜底),
 * 保证**任何**词条组合都能派生出魂印,不会出现「通洗了却无印可给」的空档。
 */
const KEY_TO_MARK: Record<string, SoulMarkId> = {
  attackPct: 'sm_atk', armorPen: 'sm_atk', woundBonus: 'sm_atk', executeThreshold: 'sm_atk',
  defensePct: 'sm_def',
  hpPct: 'sm_hp',
  critRate: 'sm_crit', critDamage: 'sm_crit', accuracy: 'sm_crit', comboRate: 'sm_crit',
  counterRate: 'sm_crit',
  damageReduction: 'sm_aegis', shieldPower: 'sm_aegis', dodgeRate: 'sm_aegis',
  critResist: 'sm_aegis', stunResist: 'sm_aegis', weakenResist: 'sm_aegis', charmResist: 'sm_aegis',
  sleepResist: 'sm_aegis', sealResist: 'sm_aegis', regenPerRound: 'sm_aegis',
  luck: 'sm_luck', dropRate: 'sm_luck', fortune: 'sm_luck', cultivationSpeed: 'sm_luck',
  qiRegenPct: 'sm_luck', breakthroughRate: 'sm_luck', tribulationResist: 'sm_luck', lifesteal: 'sm_luck',
  speed: 'sm_crit', stunRate: 'sm_crit'
}

export function soulMarkForAffixKey(key: string): SoulMarkId {
  return KEY_TO_MARK[key] ?? 'sm_luck'
}
