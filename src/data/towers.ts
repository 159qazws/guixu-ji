// 五塔数据表 —— 规格书 §11「塔类玩法」1:1 对齐。
//
// 与既有「镇虚无尽塔」(data/tower.ts,无限层公式驱动)的关系:
//   · 镇虚塔是公式驱动的无尽塔,跨转世保留战绩,原样保留、不删;
//   · 本表是**有限层、固定奖励类型**的五座玩法塔,统一为 TowerDef;
//   · 二者共用同一套爬塔战斗管线(core/tower.towerFoeSnap → gauntlet),
//     五塔只是「同一战斗的另一条奖励/上限口径」,不另造战斗系统。
//
// 数值纪律:所有层数与奖励口径读本表;核心逻辑只做折算(stoneByTier/expFromSecs),
// 不出现第二套成长曲线,也不写魔法数字。

import { BATTLE_EXP_SECS, EXP_BASE } from './constants'
import { GEM_TOWER_REWARD_INTERVAL } from './gems'

// ---------- 层数上限(§11 表) ----------

/** 天下第一楼:249 层(持续更新) */
export const HEAVEN_TOWER_MAX_FLOOR = 249
/** 灵石楼:99 层 */
export const SPIRIT_TOWER_MAX_FLOOR = 99
/** 宝石楼:150 层 */
export const GEM_TOWER_MAX_FLOOR = 150
/** 藏经阁阅历楼:40 层 */
export const SUTRA_TOWER_MAX_FLOOR = 40
/** 试剑涯:打满 500 场即触顶 */
export const TRIAL_TOWER_MAX_BATTLES = 500

// ---------- 试剑涯(§11:收益 ×6、无掉落、门票 500 文采值) ----------

/** 试剑涯收益倍率:×6(与「上限同步 ×6」同一条口径) */
export const TRIAL_TOWER_REWARD_MULT = 6
/** 试剑涯门票:500 文采值(§13.2 聚宝阁兑换) */
export const TRIAL_TOWER_TICKET_WENCAI = 500

// ---------- 逐层奖励口径 ----------

/** 通用每层灵石 n 口径:与镇虚塔首通同尺(stoneByTier(tier, n)) */
export const TOWER_FLOOR_STONE_N = 2
/** 灵石楼每层灵石 n:比通用略厚,它是纯灵石塔 */
export const SPIRIT_TOWER_STONE_N = 3
/** 天下第一楼每层经验:等效闭关秒数(与历练胜仗同一把尺) */
export const HEAVEN_TOWER_EXP_SECS = BATTLE_EXP_SECS * 3
/** 天下第一楼每层金币:基础点数(后期需求数十亿,此处只作前期补零) */
export const HEAVEN_TOWER_COIN = 10
/** 天下第一楼每层经验下限锚:任何境界都不会为 0(EXP_BASE 的零头) */
export const HEAVEN_TOWER_EXP_FLOOR = EXP_BASE / 4
/** 天下第一楼每 10 层额外 1 颗 1 级宝石 */
export const HEAVEN_TOWER_GEM_EVERY = 10
/** 藏经阁每层阅历 */
export const SUTRA_TOWER_READ = 1

// ---------- 塔定义 ----------

/** 奖励类型:五塔各自的「发什么」 */
export type TowerRewardKind = 'all' | 'stone' | 'gem' | 'read' | 'sword'

/** 重置规则:每日免费重置 / 不重置 / 按场次(试剑涯) */
export type TowerResetRule = 'daily-free' | 'none' | 'battles'

/** 一层胜利的奖励(核心折算成实物前的中性结构) */
export interface TowerReward {
  /** 灵石:折算 stoneByTier(tier, stoneN);0 = 不发 */
  stoneN: number
  /** 经验:折算 expFromSecs 的等效闭关秒数;0 = 不发 */
  expSecs: number
  /** 金币:直接点数 */
  coin: number
  /** 宝石等级;0 = 不发 */
  gemLevel: number
  /** 宝石颗数 */
  gemCount: number
  /** 阅历 */
  read: number
}

const NO_REWARD: TowerReward = { stoneN: 0, expSecs: 0, coin: 0, gemLevel: 0, gemCount: 0, read: 0 }

export interface TowerDef {
  id: string
  name: string
  /** 层数上限;试剑涯为场次上限 */
  maxFloor: number
  rewardKind: TowerRewardKind
  resetRule: TowerResetRule
  /** 通关第 floor 层(首通)应发什么。纯函数,只由层号派生。 */
  rewardFn: (floor: number) => TowerReward
  /** 无掉落(试剑涯:收益 ×6 但无任何装备/宝石掉落) */
  noDrops?: boolean
  /** 一句话说明(界面/攻略用) */
  desc: string
}

/** 天下第一楼:经验 + 金币 + 宝石 + 灵石(§11) */
function heavenReward(floor: number): TowerReward {
  const f = Math.max(1, Math.floor(floor))
  const gem = f % HEAVEN_TOWER_GEM_EVERY === 0 ? 1 : 0
  return {
    stoneN: TOWER_FLOOR_STONE_N,
    expSecs: HEAVEN_TOWER_EXP_SECS,
    coin: HEAVEN_TOWER_COIN,
    gemLevel: gem ? 1 : 0,
    gemCount: gem,
    read: 0
  }
}

/** 灵石楼:纯灵石(§11) */
function spiritReward(): TowerReward {
  return { ...NO_REWARD, stoneN: SPIRIT_TOWER_STONE_N }
}

/**
 * 宝石楼:每 3 层通关奖励 1 颗 2 级宝石(§11),其余层给 1 颗 1 级宝石垫底。
 * 「每 3 层」的判定复用 M3 的纯函数口径:floor % GEM_TOWER_REWARD_INTERVAL === 0。
 */
function gemReward(floor: number): TowerReward {
  const f = Math.max(1, Math.floor(floor))
  const isLvl2 = f % GEM_TOWER_REWARD_INTERVAL === 0
  return { ...NO_REWARD, gemLevel: isLvl2 ? 2 : 1, gemCount: 1 }
}

/** 藏经阁阅历楼:阅历(§11) */
function sutraReward(): TowerReward {
  return { ...NO_REWARD, read: SUTRA_TOWER_READ }
}

/** 试剑涯:收益 ×6、无掉落(§11) */
function trialReward(): TowerReward {
  return {
    ...NO_REWARD,
    stoneN: TOWER_FLOOR_STONE_N * TRIAL_TOWER_REWARD_MULT,
    expSecs: HEAVEN_TOWER_EXP_SECS * TRIAL_TOWER_REWARD_MULT
  }
}

export const TOWERS: TowerDef[] = [
  {
    id: 'heaven',
    name: '天下第一楼',
    maxFloor: HEAVEN_TOWER_MAX_FLOOR,
    rewardKind: 'all',
    resetRule: 'daily-free',
    rewardFn: heavenReward,
    desc: '249 层,每层每日首次重置免费;通关层数是永久进度。奖励 经验/金币/宝石/灵石。'
  },
  {
    id: 'spirit',
    name: '灵石楼',
    maxFloor: SPIRIT_TOWER_MAX_FLOOR,
    rewardKind: 'stone',
    resetRule: 'none',
    rewardFn: spiritReward,
    desc: '99 层,纯灵石产出。'
  },
  {
    id: 'gem',
    name: '宝石楼',
    maxFloor: GEM_TOWER_MAX_FLOOR,
    rewardKind: 'gem',
    resetRule: 'none',
    rewardFn: gemReward,
    desc: '150 层,每 3 层通关奖励 1 颗 2 级宝石。'
  },
  {
    id: 'sutra',
    name: '藏经阁阅历楼',
    maxFloor: SUTRA_TOWER_MAX_FLOOR,
    rewardKind: 'read',
    resetRule: 'none',
    rewardFn: sutraReward,
    desc: '40 层,产出阅历。'
  },
  {
    id: 'sword',
    name: '试剑涯',
    maxFloor: TRIAL_TOWER_MAX_BATTLES,
    rewardKind: 'sword',
    resetRule: 'battles',
    rewardFn: trialReward,
    noDrops: true,
    desc: `收益 ×${TRIAL_TOWER_REWARD_MULT},但无掉落;门票 ${TRIAL_TOWER_TICKET_WENCAI} 文采值;打满 ${TRIAL_TOWER_MAX_BATTLES} 场即触顶(上限同步 ×${TRIAL_TOWER_REWARD_MULT});后期不划算。`
  }
]

/** 难度曲线设计说明(§11 天下第一楼攻略要点,写进数据供面板展示) */
export const TOWER_DIFFICULTY_NOTES = {
  before162: '162 层前:堆穿透 + 爆伤。',
  after162: '162 层后:堆吸血 + 免伤(暴击流派失效)。',
  roundLimit: '25 回合打满 25 层极限 —— 控制链是唯一解。'
} as const

export function towerDefById(id: string): TowerDef | undefined {
  return TOWERS.find((t) => t.id === id)
}

/** 通关某层的奖励(纯函数,非法塔/层给空奖励,不凭空发账) */
export function towerRewardOf(def: TowerDef | undefined, floor: number): TowerReward {
  if (!def) return { ...NO_REWARD }
  const f = Math.floor(floor)
  if (!Number.isFinite(f) || f < 1) return { ...NO_REWARD }
  return def.rewardFn(f)
}
