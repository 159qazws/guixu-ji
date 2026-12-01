import type { MutatorDef } from '@/types'

// 变数:把「规则组合」做成可拼装的小块 —— 挑战书与今日天道的原料。
// 每条变数都必须落到引擎真支持的字段上(纯文本变数一律不收)。

export type MutatorTheme = 'survival' | 'tempo' | 'lethality' | 'evasion' | 'endurance'

/**
 * 变数 → 主题的归属表。
 *
 * 已接生产:core/expedition.ts 的 runMutation 在合并变数规则处对抽中的 ids
 * 调 `themeIdentity`,同主题凑齐时判词随战报带回(themeNote 字段),由报幕展示。
 */
export const MUTATOR_THEMES: Record<string, MutatorTheme> = {
  heal_down: 'survival', shield_thin: 'survival', scar_toll: 'survival',
  foe_dodge: 'evasion', foe_insight: 'evasion',
  time_tight: 'tempo',
  blood_surge: 'lethality', killing_air: 'lethality', heaven_wrath: 'lethality',
  foe_bulk: 'endurance', foe_ironbones: 'endurance'
}

/** 同一主题凑齐时给的「一句判词」(只报幕,不加数值) */
export const THEME_IDENTITY: Record<MutatorTheme, string> = {
  survival: '生机断绝',
  tempo: '天时如刀',
  lethality: '杀气沸腾',
  evasion: '虚影幢幢',
  endurance: '磐石难移'
}

export const MUTATORS: MutatorDef[] = [
  { id: 'heal_down', name: '生机凋敝', text: '治疗效率 -75%', rules: { healMult: 0.25 } },
  { id: 'shield_thin', name: '盾薄如纸', text: '护盾上限 25%', rules: { shieldCapRatio: 0.25 } },
  { id: 'foe_dodge', name: '敌影幢幢', text: '敌人闪避 +25%', rules: { enemyExtraMods: { dodgeRate: 0.25 } } },
  { id: 'time_tight', name: '天时紧迫', text: '回合上限 32', rules: { maxRounds: 32 } },
  { id: 'blood_surge', name: '血气翻涌', text: '敌我暴击伤害皆 +60%', rules: { playerExtraMods: { critDamage: 0.6 }, enemyExtraMods: { critDamage: 0.6 } } },
  { id: 'foe_bulk', name: '敌体魁伟', text: '敌人生命 +28%', rules: { enemyHpMult: 1.28 } },
  { id: 'killing_air', name: '杀气盈天', text: '敌我攻击皆 +25%', rules: { playerAtkMult: 1.25, enemyAtkMult: 1.25 } },
  { id: 'heaven_wrath', name: '天罚加身', text: '敌人暴击率 +15%', rules: { enemyExtraMods: { critRate: 0.15 } } },
  { id: 'scar_toll', name: '旧伤未愈', text: '每阵开场气血 60%', rules: { playerStartHpPct: 0.6 } },
  { id: 'foe_ironbones', name: '魔躯铁骨', text: '敌人生命 +15%,减伤 +10%', rules: { enemyHpMult: 1.15, enemyExtraMods: { damageReduction: 0.1 } } },
  { id: 'foe_insight', name: '看破之瞳', text: '敌人命中 +25%', rules: { enemyExtraMods: { accuracy: 0.25 } } }
]

export function mutatorDef(id: string): MutatorDef | undefined {
  return MUTATORS.find((m) => m.id === id)
}

/**
 * 同一主题的变数凑够 2 条以上,给出该主题的一句判词;否则空。
 * 生产调用点:core/expedition.ts 的 runMutation(变数合并处)。
 */
export function themeIdentity(ids: string[]): string | null {
  const count: Partial<Record<MutatorTheme, number>> = {}
  for (const id of ids) {
    const t = MUTATOR_THEMES[id]
    if (t) count[t] = (count[t] ?? 0) + 1
  }
  for (const [t, n] of Object.entries(count)) {
    if ((n ?? 0) >= 2) return THEME_IDENTITY[t as MutatorTheme]
  }
  return null
}
