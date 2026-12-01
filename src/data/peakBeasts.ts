import type { CombatSkill, EnemyDef } from '@/types'

// 领域巅峰妖兽:每一大境界有一只,破境时必须先斩它。
//
// 为什么与区域首领分开:
//   区域首领管「你能不能去下一片地方」,巅峰妖兽管「你够不够格进下一境」。
//   两者若复用同一只,破境就成了「把那关再打一遍」,失去意义。
//
// 强度定位:比同阶区域首领**明显更硬**(三维倍率与技能都更高一档),但不到碾压 ——
//   它考的是「你在本境界练到家了没有」。数值上取同阶 boss 的 1.15~1.3 倍。
//
// 每只与所在境界的意象同源(筑基→撼岳、金丹→灼丹、元婴→出窍……),
// 名字不走「妖兽」二字,而是给它们各自的种属感。

export interface PeakBeastDef extends EnemyDef {
  /** 对应的大境界(0 = 炼气→筑基这一关) */
  major: number
  /** 破境前的短描述(界面上说清「你要面对什么」) */
  intro: string
}

const S = (name: string, mult: number, rate: number, extra: Partial<CombatSkill> = {}): CombatSkill =>
  ({ name, mult, rate, ...extra })

export const PEAK_BEASTS: PeakBeastDef[] = [
  {
    id: 'pb_shanji', name: '撼岳麋', icon: '🦌', tier: 1, major: 0,
    hpMult: 3.2, atkMult: 1.5, defMult: 1.2, speed: 1.05,
    intro: '筑基于此,兽亦筑基于此 —— 它以角撼山,试你的根基稳不稳。',
    skills: [S('撼岳', 2.0, 0.35, { stun: 0.15 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.5, label: '撞山', modChanges: { attackPct: 0.35 } }]
  },
  {
    id: 'pb_zhuodan', name: '灼丹蟒', icon: '🐍', tier: 2, major: 1,
    hpMult: 3.4, atkMult: 1.6, defMult: 1.25, speed: 1.1,
    intro: '它腹中结着一枚灼丹,与你金丹同理 —— 谁的丹先碎,谁就下去。',
    skills: [S('焚息', 2.1, 0.35), S('缠丹', 1.6, 0.25, { stun: 0.2 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.45, label: '丹裂', modChanges: { damageBonus: 0.45 } }]
  },
  {
    id: 'pb_chuqiao', name: '出窍鸦', icon: '🐦‍⬛', tier: 3, major: 2,
    hpMult: 3.5, atkMult: 1.7, defMult: 1.3, speed: 1.35,
    intro: '婴成出窍者最怕它 —— 它专啄离体的元神。',
    skills: [S('啄魂', 2.3, 0.4, {}), S('掠影', 1.5, 0.3, { hits: 3 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.4, label: '夜瞳', modChanges: { critRate: 0.25, speed: 3 } }]
  },
  {
    id: 'pb_huashen', name: '化域蛟', icon: '🐲', tier: 4, major: 3,
    hpMult: 3.6, atkMult: 1.75, defMult: 1.35, speed: 1.2,
    intro: '神识化域,它亦有自己的域 —— 两域相叠,只能留下一个。',
    skills: [S('夺域', 2.4, 0.4, { shield: 0.3 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.5, label: '域合', modChanges: { defensePct: 0.5, regenPerRound: 0.04 } }]
  },
  {
    id: 'pb_lianxu', name: '踏虚犀', icon: '🦏', tier: 5, major: 4,
    hpMult: 3.75, atkMult: 1.8, defMult: 1.5, speed: 1.1,
    intro: '虚空在它蹄下如实地 —— 你若站不稳,它一撞就把你撞出界外。',
    skills: [S('踏虚', 2.6, 0.4, { stun: 0.25 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.45, label: '破界', modChanges: { armorPen: 0.3, attackPct: 0.4 } }]
  },
  {
    id: 'pb_heti', name: '合髓熊', icon: '🐻', tier: 6, major: 5,
    hpMult: 3.9, atkMult: 1.85, defMult: 1.6, speed: 0.95,
    intro: '法体合一之兽,皮肉即法宝 —— 你能破它的皮,才算合了体。',
    skills: [S('合髓', 2.7, 0.4), S('裂甲', 2.0, 0.3, {})],
    isBoss: true,
    phases: [{ hpThreshold: 0.4, label: '骨殖', modChanges: { defensePct: 0.6, damageReduction: 0.15 } }]
  },
  {
    id: 'pb_dacheng', name: '乘云鲲', icon: '🐋', tier: 7, major: 6,
    hpMult: 4.05, atkMult: 1.95, defMult: 1.6, speed: 1.15,
    intro: '大乘者欲渡众生,它却只渡自己 —— 云海之上,它比你大得多。',
    skills: [S('吞云', 2.9, 0.4, {})],
    isBoss: true,
    phases: [{ hpThreshold: 0.5, label: '鲲化', modChanges: { hpPct: 0.5, attackPct: 0.35 } }]
  },
  {
    id: 'pb_dujie', name: '历劫兽', icon: '⚡', tier: 8, major: 7,
    hpMult: 4.2, atkMult: 2.05, defMult: 1.7, speed: 1.25,
    intro: '它身上有九道旧劫痕 —— 都是没能杀掉它的人留下的。',
    skills: [S('引劫', 3.0, 0.45, { stun: 0.2 }), S('劫痕', 2.2, 0.3, {})],
    isBoss: true,
    phases: [{ hpThreshold: 0.45, label: '九劫加身', modChanges: { damageBonus: 0.6 } }]
  },
  {
    id: 'pb_zhenxian', name: '叩仙猿', icon: '🐒', tier: 9, major: 8,
    // 兽与同阶首领同档(见 peakBeast.spec 的 ±1.3 倍断言):首领那轮整体下调后
    // 这只也得跟着降,否则 tier 9 破境会比推同阶图更卡。
    hpMult: 4.35, atkMult: 2.15, defMult: 1.8, speed: 1.4,
    intro: '它早在仙门外叩了三千年,没进去 —— 它不介意再多一个陪它的。',
    skills: [S('叩关', 3.1, 0.45, {}), S('藤影', 1.8, 0.35, { hits: 4 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.5, label: '三千年', modChanges: { attackPct: 0.5, speed: 4 } }]
  },
  {
    id: 'pb_jinxian', name: '金石麟', icon: '🦄', tier: 10, major: 9,
    hpMult: 4.5, atkMult: 2.25, defMult: 2.0, speed: 1.3,
    intro: '金性不朽之兽,伤它一分,它硬一分 —— 你要在它硬起来之前解决它。',
    skills: [S('金石', 3.2, 0.45, { shield: 0.4 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.55, label: '不坏', modChanges: { defensePct: 0.8, damageReduction: 0.2 } }]
  },
  {
    id: 'pb_daluo', name: '照影凰', icon: '🦅', tier: 11, major: 10,
    hpMult: 4.65, atkMult: 2.35, defMult: 2.0, speed: 1.45,
    intro: '一证永证之兽:你曾打败过它的每一个版本,它都记得。',
    skills: [S('照影', 3.4, 0.5, {}), S('焚证', 2.4, 0.3, { heal: 0.25 })],
    isBoss: true,
    phases: [{ hpThreshold: 0.5, label: '万相', modChanges: { attackPct: 0.55, critRate: 0.2 } }]
  },
]

/** 某一大境界的巅峰妖兽 */
export function peakBeastFor(major: number): PeakBeastDef | undefined {
  return PEAK_BEASTS.find((b) => b.major === major)
}

export function peakBeastDef(id: string): PeakBeastDef | undefined {
  return PEAK_BEASTS.find((b) => b.id === id)
}

/**
 * 败北若干次之后,妖兽会更强。
 *
 * 玩家选了「加重:追加重伤 + 妖兽变强」—— 这条就是「变强」的算法。
 * 每次 +8%,上不封顶;但刻意做成线性而非指数:它是压力,不是死路,
 * 玩家练上去了照样能过(而不是被指数增长锁死)。
 */
export const BEAST_ENRAGE_STEP = 0.08
export const BEAST_MAX_STACKS = 8

export function beastEnrageMult(lossCount: number): number {
  return 1 + BEAST_ENRAGE_STEP * Math.min(BEAST_MAX_STACKS, Math.max(0, lossCount))
}

/** 妖兽当前长相(界面展示用) */
export interface BeastStatus {
  def: PeakBeastDef
  lossCount: number
  enrageMult: number
  /** 是否已被斩过(本境界是否已通过妖兽这一关) */
  slain: boolean
}
