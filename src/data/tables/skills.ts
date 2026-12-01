// 技能表 —— 规格书 §3.3 标准模板、§3.5 子技能池、§3.6 越级组合、§6.1 法宝全表。
// 每个技能恒定真元消耗 2000(§3.1),不随等级/品阶变化。

import type { CombatSkill } from '@/types'
import type { ControlType } from '@/core/battle/fourFormula'

export interface SkillDef {
  id: string
  name: string
  /** §3.1 恒定 2000,不随技能等级变化 */
  yuanCost: number
  /** 控制类型(§3.2 五种;山河扇「封回血」无视抗性,不占此列,填 null) */
  controlType: ControlType | null
  /** 控制能力值:须 > 目标对应抗性才生效(§3.2);序列按 §22「以散财童子全抗 50 为基准每阶 +25%」推 */
  controlValue: number
  /** 控制持续回合(默认 1) */
  controlRounds?: number
  /** 伤害系数(对普攻系数 1 的倍率) */
  damageCoef: number
  /**
   * 每回合发动权重 —— 与功法招式(CombatSkill.rate)同一口径,战斗时与普攻同池被抽。
   * 越强越稀有:高倍率招式的权重刻意压低,免得一招通吃(见 core/combat 的技能池)。
   */
  rate: number
  /** 多段攻击:北冥剑气 10 级攻击 4 次(§3.5) */
  subHits?: number
  /** 山河扇「封回血」:无视抗性,纯概率(§3.2);非空则忽略 controlType */
  sealHealChance?: number
  /** 来源:法宝 / 洞府 / 天机技能书 / 门派 / 等级解锁(§3.4、§6.1) */
  source: string
  /** 规格书出处(便于对账) */
  spec: string
}

// controlValue 序列(§22:散财童子全抗 50 为 1 阶,每阶 +25%):
//   50 → 51(过线 1 点,复现无伤模板) → 63(×1.25) → 78 → 98 → 122 → 153 → 191
// 注:§3.3 记「彩虹 1 级能力 50」,但控制须严格大于抗性;§6.3 配件/秘籍各使主技能 +1 级,
//     故本表取实战值 51 —— 这正是社区模板能无伤通关散财童子的原因。
export const SKILLS: SkillDef[] = [
  // ---- 控制 / 法宝(§6.1) ----
  { id: 'caihong', name: '彩虹', yuanCost: 2000, controlType: '魅惑', controlValue: 51, controlRounds: 1, damageCoef: 0.15, rate: 0.35, source: '法宝(八卦炉打造/活动免费)', spec: '§3.3/§6.1' },
  { id: 'hanbingjue', name: '寒冰诀', yuanCost: 2000, controlType: '冰冻', controlValue: 55, controlRounds: 1, damageCoef: 1.0, rate: 0.4, source: '洞府学习/等级解锁', spec: '§3.3/§3.5' },
  { id: 'shanheshan', name: '山河扇', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 0.8, rate: 0.4, sealHealChance: 0.5, source: '法宝(算卦兑卦刷)', spec: '§3.2/§6.1' },
  { id: 'qiankunshan', name: '乾坤扇', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.0, rate: 0.4, sealHealChance: 0.4, source: '法宝(25级山河扇+25级七星剑合成)', spec: '§6.1' },
  { id: 'silingfan', name: '四灵幡', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.1, rate: 0.38, source: '法宝(算卦)', spec: '§6.1' },
  { id: 'qixingjian', name: '七星剑', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.2, rate: 0.36, source: '法宝(85 级赠送)', spec: '§6.1' },
  { id: 'xuanyuanjian', name: '轩辕剑', yuanCost: 2000, controlType: '昏睡', controlValue: 40, controlRounds: 1, damageCoef: 1.3, rate: 0.34, source: '法宝(初级氪金)', spec: '§6.1' },
  { id: 'zaohuayudie', name: '造化玉碟', yuanCost: 2000, controlType: '昏睡', controlValue: 63, controlRounds: 2, damageCoef: 1.6, rate: 0.3, source: '法宝(中氪,终身携带)', spec: '§6.1' },
  { id: 'zhuxianjian', name: '诛仙剑', yuanCost: 2000, controlType: '昏睡', controlValue: 78, controlRounds: 2, damageCoef: 1.9, rate: 0.26, source: '法宝(高氪,主角佩戴)', spec: '§6.1' },
  { id: 'fengshenbang', name: '封神榜', yuanCost: 2000, controlType: '昏睡', controlValue: 98, controlRounds: 3, damageCoef: 2.3, rate: 0.22, source: '法宝(1000 元档,单体 3 回合控制)', spec: '§6.1' },
  { id: 'beimingjianqi', name: '北冥剑气', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 0.35, rate: 0.45, subHits: 4, source: '门派/天机技能书(10 级攻击 4 次)', spec: '§3.5' },
  // ---- 子技能池(§3.5) ----
  { id: 'yujianshu', name: '御剑术', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.0, rate: 0.4, source: '天机技能书/洞府', spec: '§3.5' },
  { id: 'tianwaifeixian', name: '天外飞仙', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.4, rate: 0.33, source: '天机技能书/洞府', spec: '§3.5' },
  { id: 'foguangpuzhao', name: '佛光普照', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.2, rate: 0.36, source: '天机技能书/洞府', spec: '§3.5' },
  { id: 'shenjian', name: '神剑', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.6, rate: 0.3, source: '天机技能书/洞府', spec: '§3.5' },
  { id: 'guiyuan', name: '归元', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.7, rate: 0.28, source: '天机技能书/洞府', spec: '§3.5' },
  { id: 'pomo', name: '破魔', yuanCost: 2000, controlType: null, controlValue: 0, damageCoef: 1.8, rate: 0.27, source: '天机技能书/洞府', spec: '§3.5' }
]

export function skillById(id: string): SkillDef | undefined {
  return SKILLS.find((s) => s.id === id)
}

/**
 * 技能 → 战斗快照技能(§3.4)。
 *
 * 技能书悟来的招式要进 core/combat 的技能池,这是**唯一**的转换出口 ——
 * 数值一律回读本表,不在别处另抄一份(抄一份就多一处会对不上的地方)。
 */
export function skillToCombat(id: string): CombatSkill | undefined {
  const s = skillById(id)
  if (!s) return undefined
  return {
    name: s.name,
    mult: s.damageCoef,
    rate: s.rate,
    hits: s.subHits,
    controlType: s.controlType ?? undefined,
    controlValue: s.controlValue,
    controlRounds: s.controlRounds,
    sealHealChance: s.sealHealChance
  }
}
