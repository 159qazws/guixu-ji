// 五类天劫:与原作同数同形,但克制项是归墟纪自己的设计口径 ——
// 每一种劫都在考验「一个特定构筑维度」,破绽各不同,所以解法也各不相同。

export interface TribulationDef {
  id: 'thunder' | 'backflow' | 'soulrend' | 'ironbody' | 'heavy'
  name: string
  seal: string
  desc: string
  /** 单波伤害倍率 */
  dmgMult: number
  /** 护体术(shield)对这类劫的减伤系数:0 表示护体无效 */
  shieldMult: number
  /** 每波回复(养气丹/生机)对这类劫的系数 */
  healMult: number
  /** 前置爆发:true = 首波 ×1.7(重压劫的「起手最痛」) */
  frontLoaded?: boolean
  /** 禁疗:回血一律无效(backflow 专治依赖养丹流) */
  noHeal?: boolean
}

export const TRIBULATIONS: TribulationDef[] = [
  { id: 'thunder', name: '雷鸣劫', seal: '雷', desc: '天雷贯体,专破护体灵光。宜堆减免与护持。', dmgMult: 1.15, shieldMult: 0.3, healMult: 1 },
  { id: 'backflow', name: '逆流劫', seal: '逆', desc: '气血逆流,丹药生机尽废。宜堆硬减伤与高血量。', dmgMult: 1.0, shieldMult: 1, healMult: 0, noHeal: true },
  { id: 'soulrend', name: '裂魂劫', seal: '魂', desc: '神魂受凿,波数最多。神识(减免)是唯一解药。', dmgMult: 0.85, shieldMult: 1, healMult: 1 },
  { id: 'ironbody', name: '铁躯劫', seal: '铁', desc: '天磨铁衣,钝伤害高,护体最见成效。', dmgMult: 1.25, shieldMult: 1.4, healMult: 1 },
  { id: 'heavy', name: '重压劫', seal: '镇', desc: '大道镇世,起手最痛、后劲递减。撑过前三波即胜。', dmgMult: 1.1, shieldMult: 1, healMult: 1, frontLoaded: true }
]

export function tribulationDef(id: string): TribulationDef {
  return TRIBULATIONS.find((t) => t.id === id) ?? TRIBULATIONS[0]
}
