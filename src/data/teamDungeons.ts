/**
 * 组队副本(2026-11-05)。
 *
 * 这是此前唯一一处「有日常、无系统」的空白:每日任务表里的 `q_teamup`
 * 一直挂着 legacy 标记,界面上只能读到「未开放」。本表把它补成真副本。
 *
 * 三条设计纪律:
 *   ① **组队 = 同行人数门槛**,不是另开一套战斗引擎 —— 上阵的道侣与随行灵兽
 *      本来就会在战斗里各成一格(squad),副本只是要求「至少带几位」;
 *   ② 层数与收益全部走秘境同一套函数(`secretLayerTier` / `secretLayerReward`),
 *      不在这里再造一份数值 —— 门票与产出因此自动落在 balanceAudit 守的窄带内;
 *   ③ 难度梯度靠**人数门槛 + 层数**承担,不叠随机规则:
 *      组队副本的难点是「凑不齐人进不去」,不是再来一层规则惩罚。
 */

export interface TeamDungeonDef {
  id: string
  name: string
  /** 一句话说明:这里打什么、为什么必须结伴 */
  desc: string
  /** 入阵门槛:大境界 */
  minMajor: number
  /** 入阵门槛:同行人数(道侣 + 灵兽,不含主角本人) */
  minSquad: number
  /** 总层数 */
  layers: number
  /** 敌人基准阶(逐层 +1,与秘境同一口径) */
  foeTier: number
  /** 收益倍率(交给 secretLayerReward,不在此处换算) */
  rewardMult: number
  /** 每破一层回复的气血比例(主角与队友同享) */
  healBetweenPct: number
  /** 连败几阵被逐 */
  maxLosses: number
}

/** 门票口径:与秘境同一把尺(stoneByTier(foeTier, N)) */
export const TEAM_ENTRY_STONE_N = 16

export const TEAM_DUNGEONS: TeamDungeonDef[] = [
  {
    id: 'td_sancai',
    name: '三才试阵',
    desc: '三重石台各镇一方,需有人替你看住背后 —— 独自登台者,阵势不认。',
    minMajor: 3,
    minSquad: 1,
    layers: 3,
    foeTier: 4,
    rewardMult: 1.2,
    healBetweenPct: 0.2,
    maxLosses: 2
  },
  {
    id: 'td_shuangsha',
    name: '双煞洞',
    desc: '洞中两煞轮流守夜,一人应前、一人应后;只身入洞,顾此失彼。',
    minMajor: 6,
    minSquad: 2,
    layers: 3,
    foeTier: 7,
    rewardMult: 1.15,
    healBetweenPct: 0.15,
    maxLosses: 2
  },
  {
    id: 'td_liesu',
    name: '列宿斗场',
    desc: '二十八宿虚影列阵轮战,四层台面一轮换;人少则阵眼无人可守。',
    minMajor: 9,
    minSquad: 2,
    layers: 4,
    foeTier: 10,
    rewardMult: 1.2,
    healBetweenPct: 0.12,
    maxLosses: 2
  }
]

export function teamDungeonDef(id: string): TeamDungeonDef | undefined {
  return TEAM_DUNGEONS.find((d) => d.id === id)
}

/** 当前境界可入的副本(与秘境 availableRealms 同一口径) */
export function availableTeamDungeons(major: number): TeamDungeonDef[] {
  return TEAM_DUNGEONS.filter((d) => major >= d.minMajor)
}
