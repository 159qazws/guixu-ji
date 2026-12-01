// 核心法宝(§6.1 法宝全表)与「法宝主技能」的对照。
//
// 本作把 §6.1 那 9 件核心法宝落成**可佩戴的法宝技能**:一件法宝带一个主技能(§6.3),
// 戴在主角身上就进主角技能位,戴在道侣身上就随道侣出战(§3.6 越级组合正是这么配出来的)。
// 数值**一律回读 data/tables/skills** —— 本表只登记「这件法宝的技能是哪一门、几阶能寻获」,
// 不另抄一份伤害/控制(那必然会对不上)。
//
// 「几阶能寻获」按 §6.1「定位」列的力量次序铺开:免费的核心控制最早,氪金档压到后期。
// 原作的获取列(八卦炉/算卦/氪金)照抄在 acquire 里存证;本复刻无氪金,统一挂到
// 「历练首领身上夺得」这一条(与既有 data/artifacts 的法宝同源,见 core/loot)。

import { skillById } from '@/data/tables/skills'

export interface ArtifactSkillDef {
  /** 对应 data/tables/skills 的技能 id(主技能) */
  skillId: string
  /** 从哪一阶(区域 tier)起可能寻获 */
  fromTier: number
  /** §6.1「获取」列原文(存证;本复刻统一走首领掉落) */
  acquire: string
  spec: string
}

export const ARTIFACT_SKILLS: ArtifactSkillDef[] = [
  { skillId: 'caihong', fromTier: 1, acquire: '八卦炉打造 / 活动免费', spec: '§6.1' },
  { skillId: 'shanheshan', fromTier: 2, acquire: '算卦兑卦刷', spec: '§6.1' },
  { skillId: 'silingfan', fromTier: 3, acquire: '算卦', spec: '§6.1' },
  { skillId: 'xuanyuanjian', fromTier: 3, acquire: '初级氪金', spec: '§6.1' },
  { skillId: 'qixingjian', fromTier: 6, acquire: '85 级赠送', spec: '§6.1' },
  { skillId: 'qiankunshan', fromTier: 7, acquire: '25 级山河扇 + 25 级七星剑 合成', spec: '§6.1' },
  { skillId: 'zaohuayudie', fromTier: 8, acquire: '中氪,终身携带', spec: '§6.1' },
  { skillId: 'zhuxianjian', fromTier: 9, acquire: '高氪,主角佩戴', spec: '§6.1' },
  { skillId: 'fengshenbang', fromTier: 10, acquire: '1000 元档', spec: '§6.1' }
]

export function artifactSkillById(skillId: string): ArtifactSkillDef | undefined {
  return ARTIFACT_SKILLS.find((a) => a.skillId === skillId)
}

/** 这门技能是不是法宝技能(决定它能否戴到技能位/道侣身上) */
export function isArtifactSkill(skillId: string): boolean {
  return !!artifactSkillById(skillId) && !!skillById(skillId)
}

/** 该阶(区域 tier)首领身上可能寻获的法宝技能池 */
export function artifactSkillPool(tier: number): ArtifactSkillDef[] {
  return ARTIFACT_SKILLS.filter((a) => a.fromTier <= tier)
}

/** 法宝技能名 = 技能名(名称只此一处,取自 skills 表) */
export function artifactSkillName(skillId: string): string {
  return skillById(skillId)?.name ?? skillId
}
