import type { StatKey } from '@/types'

// 「属性来处」等面板对外展示的口径:内部用英文 key + 原始小数,
// 对玩家要翻成中文名 + 带符号的读数。数值换算规则集中在这里,别散在各视图。

const LABELS: Record<StatKey, string> = {
  attackPct: '攻击加成',
  defensePct: '防御加成',
  hpPct: '气血加成',
  speed: '身法',
  critRate: '暴击率',
  critDamage: '暴击伤害',
  dodgeRate: '闪避率',
  accuracy: '命中',
  lifesteal: '吸血',
  shieldPower: '护体灵光',
  damageBonus: '增伤',
  damageReduction: '减伤',
  armorPen: '破甲',
  counterRate: '反击率',
  counterDamage: '反击伤害',
  comboRate: '连击率',
  stunRate: '震慑率',
  stunResist: '抗震慑',
  regenPerRound: '每回合回复',
  executeThreshold: '斩杀线',  // 显示为「斩杀线 +8%」= 触发增伤的血量线抬高 8 个百分点
  critResist: '抗暴',
  woundBonus: '致伤',
  weakenResist: '抗虚弱',
  charmResist: '抗魅惑',
  sleepResist: '抗昏睡',
  sealResist: '抗禁法',
  cultivationSpeed: '修行速度',
  qiRegenPct: '灵气回复',
  breakthroughRate: '突破率',
  tribulationResist: '渡劫减免',
  tribulationShield: '渡劫护体',
  tribulationHeal: '渡劫生机',
  luck: '气运',
  dropRate: '掉率',
  fortune: '福源值',
  explorationSpeed: '历练速度',
  offlineEfficiency: '离线效率'
}

/** 除身法为绝对点数外,其余内部键均为「比例」(0.08 = 8%) */
function isPercent(key: StatKey): boolean {
  return key !== 'speed'
}

export function statLabel(key: StatKey | string): string {
  return LABELS[key as StatKey] ?? String(key)
}

/** 一组属性增减 → 「攻击加成 −12% · 防御加成 −15%」;顺序随数据声明,不另排 */
export function statModsText(mods: Record<string, number>): string {
  return Object.entries(mods)
    .filter(([, v]) => Number.isFinite(v))
    .map(([k, v]) => `${statLabel(k)} ${statValueText(k, v)}`)
    .join(' · ')
}

/** 带符号读数:正 +8% / 负 −50% / 身法 +2 */
export function statValueText(key: StatKey | string, value: number): string {
  const sign = value >= 0 ? '+' : '−'
  const abs = Math.abs(value)
  if (isPercent(key as StatKey)) {
    const p = abs * 100
    const txt = Number.isInteger(p) ? `${p}` : p.toFixed(1).replace(/\.0$/, '')
    return `${sign}${txt}%`
  }
  return `${sign}${Number.isInteger(abs) ? abs : abs.toFixed(1).replace(/\.0$/, '')}`
}
