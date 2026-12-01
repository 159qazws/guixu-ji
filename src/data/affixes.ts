import type { AffixDef } from '@/types'

// 词条表:26 条精简样本(原作 113 条是内容量)。每条都同时被
// 装备生成器(写)和战斗/修行结算(读)引用 —— 读写对账留待 spec 锁。
// 数值为「该词条满级基准」,实际取值 = min + rng×(max−min),按装备品阶缩放。

export const AFFIXES: AffixDef[] = [
  { id: 'a_atk', name: '破军', desc: '攻击 +{v}', key: 'attackPct', min: 0.04, max: 0.12, weight: 60 },
  { id: 'a_def', name: '玄甲', desc: '防御 +{v}', key: 'defensePct', min: 0.04, max: 0.12, weight: 60 },
  { id: 'a_hp', name: '磐石', desc: '气血 +{v}', key: 'hpPct', min: 0.05, max: 0.14, weight: 60 },
  { id: 'a_spd', name: '疾风', desc: '身法 +{v}', key: 'speed', min: 1, max: 4, weight: 45 },
  { id: 'a_crit', name: '见隙', desc: '暴击率 +{v}', key: 'critRate', min: 0.02, max: 0.06, weight: 45 },
  { id: 'a_critd', name: '贯甲', desc: '暴击伤害 +{v}', key: 'critDamage', min: 0.1, max: 0.3, weight: 40 },
  { id: 'a_dodge', name: '凌波', desc: '闪避率 +{v}', key: 'dodgeRate', min: 0.015, max: 0.05, weight: 40, slots: ['boots', 'robe'] },
  { id: 'a_acc', name: '追魂', desc: '命中 +{v}', key: 'accuracy', min: 0.02, max: 0.06, weight: 35 },
  { id: 'a_leech', name: '噬血', desc: '吸血 +{v}', key: 'lifesteal', min: 0.02, max: 0.06, weight: 30, slots: ['weapon'] },
  { id: 'a_shield', name: '护山', desc: '护体灵光 +{v}', key: 'shieldPower', min: 0.05, max: 0.15, weight: 35, slots: ['robe', 'jade', 'hat'] },
  { id: 'a_dmg', name: '战意', desc: '伤害加深 +{v}', key: 'damageBonus', min: 0.03, max: 0.09, weight: 40 },
  { id: 'a_dr', name: '金刚', desc: '伤害减免 +{v}', key: 'damageReduction', min: 0.02, max: 0.06, weight: 35 },
  // §2.1 生存两轴:抗暴(免被暴击,长期需要)与致伤(提升敌方受伤,伤魂丹同轴)。
  // 抗暴按 §8 洗练表落在「免伤那一档」的槽位;致伤是攻方侧收益,只挂兵刃与戒指。
  { id: 'a_critres', name: '无隙', desc: '抗暴 +{v}', key: 'critResist', min: 0.02, max: 0.06, weight: 30, slots: ['robe', 'hat', 'ring'] },
  { id: 'a_wound', name: '裂魄', desc: '致伤 +{v}', key: 'woundBonus', min: 0.02, max: 0.05, weight: 24, slots: ['weapon', 'ring'] },
  { id: 'a_pen', name: '穿云', desc: '破甲 +{v}', key: 'armorPen', min: 0.05, max: 0.15, weight: 28, slots: ['weapon'] },
  { id: 'a_counter', name: '后发', desc: '反击率 +{v}', key: 'counterRate', min: 0.03, max: 0.08, weight: 26, slots: ['weapon', 'ring'] },
  { id: 'a_comboc', name: '连诀', desc: '连击率 +{v}', key: 'comboRate', min: 0.03, max: 0.08, weight: 26 },
  { id: 'a_stun', name: '摄魂', desc: '震慑率 +{v}', key: 'stunRate', min: 0.03, max: 0.07, weight: 24 },
  { id: 'a_stunr', name: '定神', desc: '抗震慑 +{v}', key: 'stunResist', min: 0.03, max: 0.08, weight: 24 },
  // §2.1「抗性」:五种控制抗性。抗震慑(定神)已有,此处补齐其余四类 ——
  // 缺了它们,敌方技能里的虚弱/魅惑/昏睡/禁法对玩家就是 100% 必中。
  // 抗禁法是后期主堆的那一条(§2.1「后期只堆禁法」),只挂卷册/玉佩/挂坠。
  { id: 'a_weakenr', name: '守拙', desc: '抗虚弱 +{v}', key: 'weakenResist', min: 0.03, max: 0.08, weight: 22 },
  { id: 'a_charmr', name: '澄心', desc: '抗魅惑 +{v}', key: 'charmResist', min: 0.03, max: 0.08, weight: 22 },
  { id: 'a_sleepr', name: '警枕', desc: '抗昏睡 +{v}', key: 'sleepResist', min: 0.03, max: 0.08, weight: 22 },
  { id: 'a_sealr', name: '寂照', desc: '抗禁法 +{v}', key: 'sealResist', min: 0.03, max: 0.08, weight: 20, slots: ['scroll', 'jade', 'pendant'] },
  { id: 'a_regen', name: '回春', desc: '每回合回复 +{v}', key: 'regenPerRound', min: 0.01, max: 0.03, weight: 26, slots: ['jade', 'pendant'] },
  { id: 'a_cult', name: '静室', desc: '修行速度 +{v}', key: 'cultivationSpeed', min: 0.02, max: 0.06, weight: 30, slots: ['hat', 'scroll', 'pendant'] },
  { id: 'a_qir', name: '纳川', desc: '灵气回复 +{v}', key: 'qiRegenPct', min: 0.04, max: 0.12, weight: 30, slots: ['scroll', 'ring'] },
  { id: 'a_bt', name: '叩天门', desc: '突破成功率 +{v}', key: 'breakthroughRate', min: 0.005, max: 0.02, weight: 12, slots: ['scroll', 'pendant'] },
  { id: 'a_trib', name: '避劫', desc: '天劫减免 +{v}', key: 'tribulationResist', min: 0.01, max: 0.03, weight: 12, slots: ['jade', 'hat', 'pendant'] },
  { id: 'a_luck', name: '吉光', desc: '机缘 +{v}', key: 'luck', min: 0.02, max: 0.05, weight: 20 },
  { id: 'a_drop', name: '探囊', desc: '掉落 +{v}', key: 'dropRate', min: 0.03, max: 0.07, weight: 20, slots: ['boots', 'ring'] },
  // 福源值(§5.6):专供「离线打宝套」——只抬普通装备与个人 BOSS 红装的掉率乘区。
  // 与「探囊」(a_drop)同落打宝两槽,同为掉落系词条,不污染其余槽位的词条池。
  { id: 'a_fuyuan', name: '福源', desc: '福源值 +{v}', key: 'fortune', min: 0.03, max: 0.1, weight: 18, slots: ['boots', 'ring'] },
  // 高段:数值顶格、权重压低 —— 可遇不可求的那一档
  { id: 'a_zhanjue', name: '斩决', desc: '斩杀线 +{v}', key: 'executeThreshold', min: 0.04, max: 0.1, weight: 6, slots: ['weapon'] },
  { id: 'a_miehun', name: '灭魂', desc: '暴击伤害 +{v}', key: 'critDamage', min: 0.2, max: 0.45, weight: 6, slots: ['weapon'] }
]

export function affixDef(id: string): AffixDef {
  return AFFIXES.find((a) => a.id === id) ?? AFFIXES[0]
}
