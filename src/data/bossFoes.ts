import type { CombatSkill, WorldFoeShape } from '@/types'

// 六类 BOSS 里「需要开打」那四类的战斗身段(§12)。
//
// 数值纪律与 data/tower.ts 完全同口径:此处**不手写任何绝对三维**,只给相对
// 「天界锚点」的比例(atkR/defR/hpR),由 core/bossBattle 走
// celestialFoeCaliber → worldFoeSnap 统一折算 —— 玩家、装备、敌人共享
// powerScale 这一条唯一成长曲线,不另立公式。
//
// 锚定阶 = 玩家当前境界阶 + 1(tierToMajor 后与玩家同境界),故不会出现
// 「境界压制」;个体差异只落在身段比例、速度与技能上。
// 身段基底取首领口径(高气血 + 两段技能,与塔守将同比例带)。

/** 锚定阶硬顶(全游戏阶位天花板,与塔/秘境同尺) */
export const BOSS_ANCHOR_TIER_CAP = 12

export interface BossFoeDef {
  /** 与 data/bossTypes.BOSS_TYPES 的 id 对齐 */
  id: string
  /** 敌人名号(开战预览与战报标题都读它) */
  name: string
  icon: string
  /** 相对天界锚点的三维比例 */
  atkR: number
  defR: number
  hpR: number
  speed: number
  skills: CombatSkill[]
  /** 造敌时的基础加码(禁法另按击杀数递增,见 core/bossBattle) */
  escalation: number
  /** 一句话点出这一战的难处(界面展示) */
  threat: string
}

const S = (name: string, mult: number, rate: number, extra: Partial<CombatSkill> = {}): CombatSkill =>
  ({ name, mult, rate, ...extra })

export const BOSS_FOES: BossFoeDef[] = [
  {
    id: 'world',
    name: '降临魔神',
    icon: '👹',
    atkR: 0.95, defR: 0.62, hpR: 2.2, speed: 1.15,
    skills: [
      S('魔焰滔天', 2.0, 0.4),
      S('神临镇压', 2.6, 0.22, { stun: 0.15 })
    ],
    escalation: 1.15,
    threat: '每日 12:00 与 21:00 各降临一次,时段内仅此一战。'
  },
  {
    id: 'wild',
    name: '荒野首领',
    icon: '🐗',
    atkR: 0.8, defR: 0.52, hpR: 1.6, speed: 1.05,
    skills: [S('蛮荒冲撞', 1.7, 0.35)],
    escalation: 0.9,
    threat: '周一/周五刷新,当日可打 40 次;单场较轻,难在次数。'
  },
  {
    id: 'tianji',
    name: '天机守关者',
    icon: '🔯',
    atkR: 0.85, defR: 0.58, hpR: 1.9, speed: 1.2,
    skills: [
      S('窥天一击', 1.9, 0.38),
      S('机变', 2.2, 0.2)
    ],
    escalation: 1.05,
    threat: '金丹期方可问天机;每关不回血、不回蓝,残血带进下一关。'
  },
  {
    id: 'forbidden',
    name: '禁法之影',
    icon: '⛓️',
    atkR: 0.9, defR: 0.6, hpR: 2.0, speed: 1.15,
    skills: [
      S('禁法压制', 2.0, 0.4),
      S('逆乱', 2.4, 0.22)
    ],
    escalation: 1,
    threat: '强度随击杀递增(每杀一次 ×1.1),越打越硬。'
  }
]

export function bossFoeById(id: string): BossFoeDef | undefined {
  return BOSS_FOES.find((b) => b.id === id)
}

/**
 * 门派禁地的「守层者」身段。
 *
 * 刻意**不进 BOSS_FOES**:那张表是「在 BOSS 一览里可直接开战」的身段名册,
 * 而禁地是一场一场往上打的层战,入口在门派页,强度还随层深变(见
 * core/bossTypes.forbiddenFloorEscalation)。若混进 BOSS_FOES,
 * BossDetailPage 会把它当成可一键开战的 BOSS,旁路掉整套层数逻辑。
 */
export const SECT_FORBIDDEN_FOE: BossFoeDef = {
  id: 'sect_forbidden',
  name: '守层者',
  icon: '🗿',
  atkR: 0.9, defR: 0.6, hpR: 2.0, speed: 1.12,
  skills: [
    S('禁地镇压', 2.0, 0.4),
    S('护山一击', 2.4, 0.22)
  ],
  escalation: 1,
  threat: '一层一个守层者,越深越硬;战力不到均势点者,不得闯。'
}

/** 锚定阶 = min(硬顶, 玩家境界阶 + 1);tierToMajor 后与玩家同境界,不触发压制 */
export function bossAnchorTier(major: number): number {
  return Math.min(BOSS_ANCHOR_TIER_CAP, Math.max(1, Math.floor(major) + 1))
}

/** 造敌人快照用的身段(去掉本文件自己的元字段,只留 WorldFoeShape) */
export function bossFoeShape(def: BossFoeDef): WorldFoeShape {
  return {
    name: def.name,
    icon: def.icon,
    atkR: def.atkR,
    defR: def.defR,
    hpR: def.hpR,
    speed: def.speed,
    skills: def.skills
  }
}
