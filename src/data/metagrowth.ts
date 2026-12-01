import type { StatMods } from '@/types'
import type { MailAttachment } from '@/core/mail/attachments'
import { PETS } from '@/data/pets'
import { GONGFA } from '@/data/gongfa'
import { ARTIFACTS } from '@/data/artifacts'
import { ENDINGS } from '@/data/endings'
import { SCRIPTURES } from '@/data/scriptures'

// P3 长线成长的**数据表** —— 修行簿 / 传承 / 收集总目标 / 里程碑纪元。
//
// 定位:这是**数据**,不是玩法。怎么算等级、评传承阶、判完成度、定纪元门槛
// 一律由唯一出口 core/metagrowth 消费;界面只读该出口的视图,不自行遍历本表。
//
// 纪律:
//   · mods 的键**必须**出自 StatKey(与成就 rewardMods 同一条纪律),幅度要小 ——
//     长线加成是「练了很久」的刻度,不是第二条战力曲线,不许破 balanceSpec 上界;
//   · 收集总数**在模块加载时从真实表取长度**,不硬编码 —— 免得图鉴扩表后目标漂移;
//   · 纪元奖励附件 id 完全复用邮件附件白名单,不新造第二套 id。

// ============ 修行簿(账号等级) ============

export interface MetaLevelTier {
  level: number
  /** 达到该等级所需的**累计账号经验**(单调递增) */
  exp: number
  name: string
  /** 永久小幅加成(键须出自 StatKey) */
  mods: StatMods
}

/** 修行簿等级曲线。首档 exp=0(建号即 1 级),此后门槛递增,加成逐档变强但始终很小 */
export const META_LEVEL_TIERS: MetaLevelTier[] = [
  { level: 1, exp: 0, name: '初入江湖', mods: {} },
  { level: 2, exp: 120, name: '略窥门径', mods: { cultivationSpeed: 0.01 } },
  { level: 3, exp: 320, name: '初露锋芒', mods: { attackPct: 0.01 } },
  { level: 4, exp: 640, name: '小有所成', mods: { defensePct: 0.01, hpPct: 0.01 } },
  { level: 5, exp: 1100, name: '一方修士', mods: { critRate: 0.01, dropRate: 0.01 } },
  { level: 6, exp: 1800, name: '声名渐起', mods: { cultivationSpeed: 0.02, luck: 0.01 } },
  { level: 7, exp: 2800, name: '名动一方', mods: { attackPct: 0.02, hpPct: 0.01 } },
  { level: 8, exp: 4200, name: '道法圆熟', mods: { defensePct: 0.02, critRate: 0.01 } },
  { level: 9, exp: 6200, name: '登堂入室', mods: { cultivationSpeed: 0.03, breakthroughRate: 0.01 } },
  { level: 10, exp: 9000, name: '一代宗师', mods: { attackPct: 0.02, defensePct: 0.02, hpPct: 0.02 } },
  { level: 11, exp: 13000, name: '问道真仙', mods: { luck: 0.02, dropRate: 0.02, cultivationSpeed: 0.03 } },
  { level: 12, exp: 19000, name: '归墟留名', mods: { attackPct: 0.03, critRate: 0.02, hpPct: 0.02 } }
]

/** 修行簿最高等级 */
export const META_LEVEL_MAX = META_LEVEL_TIERS[META_LEVEL_TIERS.length - 1].level

// ============ 传承(Prestige) ============

export interface PrestigeTier {
  tier: number
  /** 需累计转世次数 */
  reqLives: number
  /** 需累计道果数 */
  reqFruit: number
  mods: StatMods
}

/** 传承阶:由「转世次数 + 道果数」两个维度共同派生(两者都达标才升阶)。纵向不封顶轴 */
export const PRESTIGE_TIERS: PrestigeTier[] = [
  { tier: 1, reqLives: 1, reqFruit: 0, mods: { cultivationSpeed: 0.01 } },
  { tier: 2, reqLives: 3, reqFruit: 0, mods: { attackPct: 0.01, defensePct: 0.01 } },
  { tier: 3, reqLives: 5, reqFruit: 1, mods: { hpPct: 0.01, dropRate: 0.01 } },
  { tier: 4, reqLives: 8, reqFruit: 3, mods: { critRate: 0.01, cultivationSpeed: 0.02 } },
  { tier: 5, reqLives: 12, reqFruit: 6, mods: { attackPct: 0.02, hpPct: 0.02, luck: 0.01 } },
  { tier: 6, reqLives: 18, reqFruit: 12, mods: { defensePct: 0.02, breakthroughRate: 0.01 } },
  { tier: 7, reqLives: 26, reqFruit: 20, mods: { attackPct: 0.03, critRate: 0.02, hpPct: 0.02 } }
]

/** 传承最高阶 */
export const PRESTIGE_MAX = PRESTIGE_TIERS[PRESTIGE_TIERS.length - 1].tier

// ============ 收集总目标(图鉴完成度) ============

export type CollectionCategory = 'pet' | 'gongfa' | 'artifact' | 'ending' | 'mark' | 'scripture'

/** 道痕目标:与存档上限 MAX_MARKS 同口径(道痕是最多留 60 道) */
export const META_MARK_TARGET = 60

/**
 * 各分类的**总条目数** —— 在模块加载时从真实表取长度(道痕用固定上限),
 * 图鉴一旦扩表,这里随之自动更新,完成度目标不会悄悄漂移。
 */
export const COLLECTION_TARGETS: Record<CollectionCategory, number> = {
  pet: PETS.length,
  gongfa: GONGFA.length,
  artifact: ARTIFACTS.length,
  ending: ENDINGS.length,
  mark: META_MARK_TARGET,
  scripture: SCRIPTURES.length
}

export interface CollectionGoal {
  id: string
  name: string
  category: CollectionCategory
  /** 需达到的完成度比例(0~1],达到即给全局加成 */
  ratio: number
  mods: StatMods
}

/** 收集总目标:每类完成度到一定比例即解锁一份全局小幅加成 */
export const COLLECTION_GOALS: CollectionGoal[] = [
  { id: 'col_pet_half', name: '灵兽半识', category: 'pet', ratio: 0.5, mods: { hpPct: 0.01 } },
  { id: 'col_gongfa_half', name: '功法半通', category: 'gongfa', ratio: 0.5, mods: { cultivationSpeed: 0.02 } },
  { id: 'col_artifact_half', name: '法宝初聚', category: 'artifact', ratio: 0.5, mods: { attackPct: 0.01 } },
  { id: 'col_ending_half', name: '结局半参', category: 'ending', ratio: 0.5, mods: { luck: 0.01 } },
  { id: 'col_mark_half', name: '道痕渐深', category: 'mark', ratio: 0.5, mods: { defensePct: 0.01 } },
  { id: 'col_pet_full', name: '灵兽尽识', category: 'pet', ratio: 1, mods: { hpPct: 0.02 } },
  { id: 'col_artifact_full', name: '法宝尽聚', category: 'artifact', ratio: 1, mods: { attackPct: 0.02, critRate: 0.01 } },
  { id: 'col_scripture_half', name: '典籍半览', category: 'scripture', ratio: 0.5, mods: { cultivationSpeed: 0.01 } },
  { id: 'col_scripture_full', name: '典籍尽览', category: 'scripture', ratio: 1, mods: { critRate: 0.01 } }
]

// ============ 里程碑纪元 ============

export interface EraGoal {
  name: string
  category: CollectionCategory
  /** 需达到的完成度比例(0~1] */
  ratio: number
}

export interface EraDef {
  id: string
  name: string
  /** 硬前置:修行簿等级门槛 */
  minLevel: number
  /** 纪元目标:某类收集完成度达标 */
  goal: EraGoal
  /** 结算奖励(经邮件投递,附件走邮件白名单) */
  reward: MailAttachment[]
}

/** 里程碑纪元:以「纪元」为单位的长线叙事包装,每纪元一批目标 + 结算奖励 */
export const ERAS: EraDef[] = [
  {
    id: 'era_1', name: '开元之纪', minLevel: 3,
    goal: { name: '灵兽半识', category: 'pet', ratio: 0.5 },
    reward: [{ type: 'currency', id: 'lingshi', n: 5000 }]
  },
  {
    id: 'era_2', name: '问道之纪', minLevel: 6,
    goal: { name: '功法半通', category: 'gongfa', ratio: 0.5 },
    reward: [{ type: 'currency', id: 'lingshi', n: 20000 }, { type: 'currency', id: 'xiayi', n: 50 }]
  },
  {
    id: 'era_3', name: '归墟之纪', minLevel: 10,
    goal: { name: '法宝初聚', category: 'artifact', ratio: 0.5 },
    reward: [{ type: 'currency', id: 'lingshi', n: 80000 }, { type: 'currency', id: 'mingsheng', n: 100 }]
  }
]

// ============ 账号经验来源(唯一来源表) ============

/**
 * 修行簿经验的**唯一来源表**:既有计数器 id → 单位经验权重。
 * key 必须是 useGame().counters 里真实存在的计数(battleWins/bossKills/... 均已有 track 点),
 * 否则等于声明了却发不出经验。
 */
export const META_EXP_WEIGHTS: Record<string, number> = {
  battleWins: 1,
  bossKills: 8,
  realms_advanced: 12,
  secretClears: 10,
  chainsDone: 20,
  marketDeals: 2,
  outings: 3,
  resonances: 6,
  stonesEarned: 0.00002
}

/** 每次转世入账经验 */
export const META_EXP_REBIRTH = 80
/** 每通一界入账经验 */
export const META_EXP_WORLD_CLEAR = 40
/** 每通关一次试炼入账经验 */
export const META_EXP_TRIAL_CLEAR = 30
/** 终章破关一次性入账经验 */
export const META_EXP_FINALE = 300
/** 每点赛季经验折算的账号经验 */
export const META_EXP_SEASON = 1
