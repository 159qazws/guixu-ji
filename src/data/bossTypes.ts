// BOSS 类型表 —— 规格书 §12「BOSS 玩法」1:1 对齐。
//
// 六类 BOSS 各有入口/掉落/次数限制;数条硬口径集中于此:
//   · 世界 BOSS(魔神来袭)整日单场,每人每自然日 1 次,北京时间 0 点重置;
//   · 野外 BOSS 周一/周五刷新,当日 40 次(北京时间星期);
//   · 门派禁地 BOSS 叛门后 3 天不可打;
//   · 天机榜每关不回血回蓝(金丹期起)。
// 具体战斗一律复用 core/battle/fourFormula 与 gauntlet 管线,不在此另造战斗。

import type { DaoistQuality } from '@/data/companions'

// ---------- 世界 BOSS(整日单场 · 全服共享血条) ----------
//
// 世界 BOSS 是一场**全服共享血条**的合力讨伐:血条总量为**固定值**(不随在线人数伸缩),
// 每人每自然日限挑战 1 次,北京时间 0 点重置;按单人单次打出的**真实伤害**做全服排名。
//
// 为什么用真实伤害而非「点数」:
//   需求要求「按单次攻击造成的最终伤害数值全服排名」,且血条为一个固定值 —— 二者同口径,
//   一律以战斗打出的原始伤害计,不再做境界归一。
//
// 2026-10 难度曲线复审:战斗曲线由 realmScale 3.6^9×4.4^2 ≈ 1.97e6 收敛到 3.0^9×2.25^2 ≈ 9.96e4
// (终局基础三维降约 19.7×),玩家单次真实伤害同比例下降。血条若不重标定,所需攻击次数会平白
// 放大 ~19.7×,全服在「每人每日 1 次」下再也打不死。故 1e11 → 5e9(÷19.7,取整),
// 维持「所需攻击次数」这一相对口径不变(可击杀性守卫见 worldBoss.spec.ts)。

/** 世界 BOSS 固定血量上限(真实伤害口径):50 亿。固定值,任何配置/玩法不得改写 */
export const WORLD_BOSS_HP = 5_000_000_000
/** 每人每自然日可挑战世界 BOSS 的次数(北京时间 0 点重置) */
export const WORLD_BOSS_DAILY_ATTEMPTS = 1
/** 日末懒结算的回溯上限(天):更早的未结算日作废,避免长停服后无界循环 */
export const WORLD_BOSS_SETTLE_LOOKBACK_DAYS = 7

/** 「在线」判定窗口:近 15 分钟内有过服务端活跃记录(server 侧 active_at;仅作信息展示) */
export const WORLD_BOSS_ONLINE_WINDOW_MS = 15 * 60 * 1000
/** 单次挑战即时奖励(名声/侠义/灵石)按个人斩杀占比折算的上限(= 个人血条的 120%) */
export const WORLD_BOSS_SHARE_CAP = 1.2
/** 单次挑战打满个人血条时的灵石基准数(走 stoneByTier 按阶折算) */
export const WORLD_BOSS_STONE_PER_FULL = 3
/** 全服合力击败时,每位参战者额外所得的名声/侠义(走邮箱投递) */
export const WORLD_BOSS_KILL_FAME = 30
export const WORLD_BOSS_KILL_XIAYI = 60

// ---------- 世界 BOSS 排名奖 / 参与奖(邮箱发放) ----------

/** 排名奖名额:伤害排名前 N 名 */
export const WORLD_BOSS_RANK_REWARD_N = 3

/**
 * 前 N 名的专属战利品(名次 → 装备品质阶 + 顶级材料 + 名声)。
 * 稀有级以上 = 极品(4)/仙品(5)装备 + 混元天晶;装备在领取时按玩家当前阶现生成。
 */
export interface WorldBossRankReward {
  rank: number
  /** 装备强制品质阶(极品=4 / 仙品=5) */
  equipRank: number
  /** 混元天晶数量 */
  crystal: number
  /** 名声 */
  fame: number
}

export const WORLD_BOSS_RANK_REWARDS: readonly WorldBossRankReward[] = [
  { rank: 1, equipRank: 5, crystal: 5, fame: 300 },
  { rank: 2, equipRank: 4, crystal: 3, fame: 180 },
  { rank: 3, equipRank: 4, crystal: 2, fame: 120 }
]

/** 参与奖人物卡档位(中/下等随机) */
export const WORLD_BOSS_PARTICIPATION_CARDS: readonly DaoistQuality[] = ['下品', '中品']
/** 参与奖单次给的人物卡数量上限(1 ~ 此值) */
export const WORLD_BOSS_PARTICIPATION_CARD_MAX = 3
/** 参与奖道侣灵魂的品级(品质较差的;只从这些品级的道侣里随机抽一位) */
export const WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES: readonly DaoistQuality[] = ['下品', '中品']

/** 世界 BOSS 仅在线可战:离线时入口置灰并出示的提示语(界面与云 store 共用一句) */
export const WORLD_BOSS_OFFLINE_HINT = '需联网 · 多人玩法'

// ---------- 野外 BOSS(§12) ----------

/** 野外 BOSS 刷新星期(0=周日 … 6=周六):周一(1)与周五(5) */
export const WILD_BOSS_DAYS = [1, 5] as const
/** 野外 BOSS 当日挑战上限(次) */
export const WILD_BOSS_DAILY_LIMIT = 40

// ---------- 门派禁地(§12) ----------

/** 叛门后禁地 BOSS 的封锁天数 */
export const SECT_FORBIDDEN_LOCK_DAYS = 3

// ---------- 天机榜(§12 / §12.2) ----------

/** 天机榜解锁境界:金丹期 */
export const TIANJI_MIN_MAJOR = 2
/** 天机每关不回血:关间恢复比例 0 */
export const TIANJI_HEAL_BETWEEN = 0
/** 天机每关不回蓝(真元不回复) */
export const TIANJI_NO_YUAN_RECOVER = true
/** 天机每日兑换次数(§12.2):花名声换技能书 */
export const TIANJI_DAILY_EXCHANGE_LIMIT = 1

// ---------- 奖励口径(BOSS 产出,§12) ----------

/** 世界 BOSS 每次挑战:名声 + 侠义(§12「名声、侠义」)—— 按当次伤害占比折算,打满得全额 */
export const WORLD_BOSS_FAME = 10
export const WORLD_BOSS_XIAYI = 20
/** 野外 BOSS 每场:侠义(§12) */
export const WILD_BOSS_XIAYI = 5
/** 天机每关:名声(§13.1「名声:天机产出」) */
export const TIANJI_FAME = 3
/** 天机值兑换:花名声换技能书(书名由玩家指定,见 stores/bosses.exchangeTianji) */
export const TIANJI_EXCHANGE_FAME_COST = 30
/** 书已换尽时的兜底:换一袋灵石(§12.2「每天可换 1 次」的名额不作废) */
export const TIANJI_EXCHANGE_STONE_N = 40

// ---------- 类型表 ----------

export interface BossTypeDef {
  id: string
  name: string
  /** 入口(主页/战斗/门派…,照抄 §12 表) */
  entry: string
  /** 掉落物名目 */
  drops: string[]
  /** 次数限制说明 */
  limit: string
  /** 规格书出处 */
  spec: string
}

export const BOSS_TYPES: BossTypeDef[] = [
  {
    id: 'personal',
    name: '个人 BOSS',
    entry: '主页→奇遇→首领挑战',
    drops: ['装备(可出红装)', '洗髓丹'],
    limit: '每日',
    spec: '§12'
  },
  {
    id: 'world',
    name: '世界 BOSS(魔神来袭)',
    entry: '战斗→BOSS→世界 BOSS(需联网)',
    drops: ['名声', '侠义', '灵石', '排名奖(前3:道器/神品装备+混元天晶)', '参与奖(中/下人物卡+道侣灵魂)'],
    limit: '每自然日 1 次(北京 0 点重置);全服共享 50 亿固定血条,按单次伤害排名',
    spec: '§12'
  },
  {
    id: 'wild',
    name: '野外 BOSS',
    entry: '战斗→野外首领',
    drops: ['侠义', '混元天晶'],
    limit: '周一/周五刷新(40 次)',
    spec: '§12'
  },
  {
    id: 'sect_forbidden',
    name: '门派禁地 BOSS',
    entry: '主页→门派→门派禁地',
    drops: ['威望', '门贡', '太一石', '法宝附件'],
    limit: '叛门后 3 天不可打',
    spec: '§12'
  },
  {
    id: 'tianji',
    name: '天机榜',
    entry: '主页→奇遇→天机之争',
    drops: ['天机值→技能书'],
    limit: '每关不回血回蓝',
    spec: '§12'
  },
  {
    id: 'forbidden',
    name: '禁法 BOSS',
    entry: '禁地',
    drops: ['神通材料'],
    limit: '难度随击杀次数递增',
    spec: '§12'
  }
]

export function bossTypeById(id: string): BossTypeDef | undefined {
  return BOSS_TYPES.find((b) => b.id === id)
}
