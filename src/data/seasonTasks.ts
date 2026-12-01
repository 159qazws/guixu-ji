// 战令任务表 —— 借鉴参考游戏 ZhanLingTaskPanel.prefab 的信息架构(每日 / 每周两类),
// 但任务名、条件与数值全为本作自拟,不搬原作素材。
//
// 纪律(与 data/questDaily 同一套):
//   · 进度统计**复用既有 game.counters 计数名**(能复用就复用,不新造没有产出源的计数),
//     每个计数名都必须真有一处 track('xxx') 调用点,否则该任务进度恒 0、永远领不了;
//   · 任务完成即领,领取时经 stores/season 的 accrue(SEASON_EXP_BY_ACTION 唯一出口)
//     折算战令经验 —— 每项挂的 action 必须落在该表内,不另立第二套发经验路径。

import type { MailAttachment } from '@/core/mail/attachments'

export type SeasonTaskCadence = 'daily' | 'weekly'

export interface SeasonTaskDef {
  id: string
  /** 每日 / 每周:进度基线随之按北京日 / 北京周重开 */
  cadence: SeasonTaskCadence
  name: string
  /** 完成条件描述 */
  requirement: string
  /** 对接的既有计数名(见 core/dataIntegrity 的 track() 审计口径) */
  counter: string
  /** 目标值 */
  target: number
  /** 领取时折算的**既有动作键**(必在 SEASON_EXP_BY_ACTION 内) */
  action: string
}

/** 每日战令任务:当日进度从开日基线起算,跨北京 0 点重开 */
export const SEASON_DAILY_TASKS: SeasonTaskDef[] = [
  { id: 'st_d_login', cadence: 'daily', name: '每日归位', requirement: '登录即达', counter: 'dailyLogin', target: 1, action: 'market.buy' },
  { id: 'st_d_battle', cadence: 'daily', name: '历练十场', requirement: '累计打怪 10 次', counter: 'battleWins', target: 10, action: 'inventory.usePill' },
  { id: 'st_d_boss', cadence: 'daily', name: '讨伐首领', requirement: '讨伐 2 名首领', counter: 'bossKills', target: 2, action: 'boss.fight' },
  { id: 'st_d_secret', cadence: 'daily', name: '秘境探幽', requirement: '通关 1 座秘境', counter: 'secretClears', target: 1, action: 'boss.fight' },
  { id: 'st_d_quiz', cadence: 'daily', name: '新科试炼', requirement: '交卷 1 次', counter: 'quizzes', target: 1, action: 'inventory.usePill' },
  { id: 'st_d_inn', cadence: 'daily', name: '客栈往来', requirement: '在客栈花销 1 次', counter: 'innVisits', target: 1, action: 'market.pawn' },
  { id: 'st_d_memorial', cadence: 'daily', name: '叩首膜拜', requirement: '膜拜 1 次', counter: 'memorials', target: 1, action: 'market.buy' },
  { id: 'st_d_stone', cadence: 'daily', name: '日进斗金', requirement: '累计入账灵石 5000', counter: 'stonesEarned', target: 5000, action: 'market.buy' },
  { id: 'st_d_loot', cadence: 'daily', name: '拾遗探宝', requirement: '拾取 5 件掉落', counter: 'lootPicked', target: 5, action: 'inventory.usePill' },
  { id: 'st_d_craft', cadence: 'daily', name: '开炉炼丹', requirement: '炼丹 1 次', counter: 'pillsCrafted', target: 1, action: 'inventory.usePill' },
  { id: 'st_d_shrine', cadence: 'daily', name: '一炷香火', requirement: '在山神庙上香 1 次', counter: 'gridShrineOffers', target: 1, action: 'market.buy' },
  { id: 'st_d_post', cadence: 'daily', name: '荒驿歇脚', requirement: '在荒驿歇脚 1 次', counter: 'gridPostRests', target: 1, action: 'market.buy' }
]

/** 每周战令任务:进度从开周基线起算,跨北京周一 0 点重开 */
export const SEASON_WEEKLY_TASKS: SeasonTaskDef[] = [
  { id: 'st_w_battle', cadence: 'weekly', name: '周战二百', requirement: '累计打怪 200 次', counter: 'battleWins', target: 200, action: 'boss.fight' },
  { id: 'st_w_explore', cadence: 'weekly', name: '历练周游', requirement: '完成 20 次历练', counter: 'explores', target: 20, action: 'market.buy' },
  { id: 'st_w_boss', cadence: 'weekly', name: '荡寇十二', requirement: '讨伐 12 名首领', counter: 'bossKills', target: 12, action: 'boss.fight' },
  { id: 'st_w_worldboss', cadence: 'weekly', name: '合讨天倾', requirement: '挑战 3 次世界 BOSS', counter: 'worldBossKills', target: 3, action: 'worldboss.challenge' },
  { id: 'st_w_tower', cadence: 'weekly', name: '登楼十层', requirement: '登天下第一楼 10 层', counter: 'heavenTowerClears', target: 10, action: 'player.breakthrough' },
  { id: 'st_w_sect', cadence: 'weekly', name: '宗门奉献', requirement: '宗门捐赠 5 次', counter: 'sectDonations', target: 5, action: 'sect.donate' },
  { id: 'st_w_pill', cadence: 'weekly', name: '炼化丹药', requirement: '服用丹药 15 次', counter: 'pillsUsed', target: 15, action: 'inventory.usePill' },
  { id: 'st_w_market', cadence: 'weekly', name: '坊市精算', requirement: '坊市成交 30 笔', counter: 'marketDeals', target: 30, action: 'market.buy' },
  { id: 'st_w_realms', cadence: 'weekly', name: '破境有功', requirement: '破境 3 次', counter: 'realms_advanced', target: 3, action: 'player.breakthrough' },
  { id: 'st_w_reincarnate', cadence: 'weekly', name: '轮回再世', requirement: '兵解转世 1 次', counter: 'reincarnations', target: 1, action: 'player.reincarnate' },
  { id: 'st_w_horse', cadence: 'weekly', name: '驿马千里', requirement: '荒驿换马 5 次', counter: 'gridHorseRides', target: 5, action: 'market.buy' },
  { id: 'st_w_landmark', cadence: 'weekly', name: '山野行迹', requirement: '处置地标 15 次', counter: 'gridLandmarkChoices', target: 15, action: 'market.buy' }
]

/** 全表(每日前、每周后):界面按 cadence 分栏,查询出口与核心视图都认这一份 */
export const SEASON_TASKS: SeasonTaskDef[] = [...SEASON_DAILY_TASKS, ...SEASON_WEEKLY_TASKS]

/** 按 id 查任务(未知回 undefined) */
export function seasonTaskById(id: string): SeasonTaskDef | undefined {
  return SEASON_TASKS.find((t) => t.id === id)
}

/**
 * 周课宝箱:每周全部周课达成后的一次性附件。
 * 走邮件投递(既有发奖出口),id 全部落在邮件附件白名单内。
 */
export const WEEKLY_CHEST_REWARD: MailAttachment[] = [
  { type: 'currency', id: 'lingshi', n: 8000 },
  { type: 'currency', id: 'xiayi', n: 60 },
  { type: 'currency', id: 'zhenyuan', n: 100 },
]
