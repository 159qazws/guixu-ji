import type { CombatRules } from '@/types'

// 逆旅契:一世只能签一份,签下不可解除,**不退** ——
// 可退的道果花费是假的花费。唯一的回报是履历,而履历不进任何计算。
//
// 2026-10 扩充(6 → 12):按 ROADMAP §4.1「每阶位 2~3 条」把可选面拉开 ——
// 六条只覆盖六种刻度(回复/回合/开局血/敌强/我弱/命中),想走极端路线没得挑。
// 新增六条各压不同刻度或刻度组合,代价(道果)随烈度上浮。全部只用引擎真支持的
// CombatRules 字段,方向一律「加难」(isPurelyAdverse 守着,spec 逐条断言)。

export const DEFAULT_MAX_ROUNDS = 40

export interface LifeTrialDef {
  id: string
  name: string
  seal: string
  desc: string
  ruleText: string
  cost: number
  rules: CombatRules
}

export const LIFE_TRIALS: LifeTrialDef[] = [
  { id: 'tr_gu', name: '孤行契', seal: '孤', cost: 24, desc: '独行不疗,向死而生。', ruleText: '一切回复减至四分之一', rules: { healMult: 0.25 } },
  { id: 'tr_ji', name: '疾行契', seal: '疾', cost: 30, desc: '速战速决,不容迟疑。', ruleText: '回合上限压至 30', rules: { maxRounds: 30 } },
  { id: 'tr_can', name: '残躯契', seal: '残', cost: 36, desc: '带残躯上阵,以命换道。', ruleText: '开场仅余七成气血', rules: { playerStartHpPct: 0.7 } },
  { id: 'tr_ni', name: '逆锋契', seal: '逆', cost: 48, desc: '逆锋而行,敌强我更强。', ruleText: '敌方攻防气血皆涨', rules: { enemyAtkMult: 1.3, enemyHpMult: 1.2 } },
  { id: 'tr_cang', name: '藏锋契', seal: '藏', cost: 54, desc: '锋芒内敛,出手无力。', ruleText: '我方攻势削三成', rules: { playerAtkMult: 0.7 } },
  { id: 'tr_meng', name: '蒙目契', seal: '蒙', cost: 60, desc: '不看对手,只凭直觉接招。', ruleText: '我方命中 −两成', rules: { playerExtraMods: { accuracy: -0.2 } } },
  // —— 2026-10 扩充:每阶位再添 2~3 条,把极端路线放出来。
  { id: 'tr_suo', name: '缩地契', seal: '缩', cost: 34, desc: '寸地无回旋,迟则生变。', ruleText: '回合上限压至 20', rules: { maxRounds: 20 } },
  { id: 'tr_jin', name: '销骨契', seal: '销', cost: 42, desc: '护体如薄纸,一击即穿。', ruleText: '护盾上限压至三成气血', rules: { shieldCapRatio: 0.3 } },
  { id: 'tr_chen', name: '沉疴契', seal: '疴', cost: 46, desc: '旧伤未愈,再战即裂。', ruleText: '开场仅余一半气血,回复减至八分之一', rules: { playerStartHpPct: 0.5, healMult: 0.125 } },
  { id: 'tr_kuang', name: '狂敌契', seal: '狂', cost: 52, desc: '敌皆癫狂,不惧生死。', ruleText: '敌方攻势 +45%、气血 +15%', rules: { enemyAtkMult: 1.45, enemyHpMult: 1.15 } },
  { id: 'tr_jue', name: '绝援契', seal: '绝', cost: 58, desc: '四顾无援,只余孤剑。', ruleText: '我方攻势削四分之一,敌方气血 +30%', rules: { playerAtkMult: 0.75, enemyHpMult: 1.3 } },
  { id: 'tr_long', name: '聋聩契', seal: '聋', cost: 66, desc: '目盲耳聋,全凭肉搏。', ruleText: '我方命中 −35%、暴击 −两成', rules: { playerExtraMods: { accuracy: -0.35, critRate: -0.2 } } }
]

export function lifeTrialDef(id: string): LifeTrialDef | undefined {
  return LIFE_TRIALS.find((t) => t.id === id)
}

/** 列出所有「减难」之处:一条都不许有 */
export function adverseViolations(rules: CombatRules): string[] {
  const v: string[] = []
  if ((rules.playerAtkMult ?? 1) > 1) v.push('我方攻击被抬高')
  if ((rules.enemyAtkMult ?? 1) < 1) v.push('敌方攻击被压低')
  if ((rules.enemyHpMult ?? 1) < 1) v.push('敌方气血被压低')
  if ((rules.healMult ?? 1) > 1) v.push('治疗被抬高')
  if ((rules.shieldCapRatio ?? 1) > 1) v.push('护盾上限被抬高')
  if ((rules.playerStartHpPct ?? 1) > 1) v.push('开场气血被抬高')
  if ((rules.maxRounds ?? DEFAULT_MAX_ROUNDS) > DEFAULT_MAX_ROUNDS) v.push('回合上限被放宽')
  for (const [k, val] of Object.entries(rules.playerExtraMods ?? {})) if ((val as number) > 0) v.push(`我方额外加成 ${k} 为正`)
  for (const [k, val] of Object.entries(rules.enemyExtraMods ?? {})) if ((val as number) < 0) v.push(`敌方额外加成 ${k} 为负`)
  if (rules.perRounds) v.push('含回合增益结构(那是 buff,不是逆境)')
  return v
}

export function isPurelyAdverse(rules: CombatRules): boolean {
  return adverseViolations(rules).length === 0
}
