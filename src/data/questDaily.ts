// 每日任务表 —— 规格书 §15.1「每日任务清单(原作 18 项,1:1 全表)」。
//
// 进度统计口径:每项挂一个 game.counters 里的计数名(能复用既有计数器就复用,
// 例如「打怪 3000 次」直接用 battleWins),由 stores/daily 统一读取,不另造重复统计。
// 每个计数名都必须有真实产出源(见 core/dataIntegrity 的 track() 审计口径):
//   dailyLogin ← stores/daily.ensure 跨日登录;quizzes ← answerQuiz 交卷;
//   backups ← 导出存档 / 上传云端;teamups ← core/teamDungeon 通关组队副本。

import type { GNum } from '@/utils/gnum'
import { gnMulN, gn } from '@/utils/gnum'

/** 日常表规模(§15.1 全表 18 项;spec 锁此值) */
export const DAILY_QUEST_COUNT = 18

/** 领取一项日常的基础灵石 n 口径(走 stoneByTier(tier, n),不写魔法数字) */
export const QUEST_CLAIM_STONE_N = 3

/** 膜拜:≤134 级给「当前升级所需经验的百分比」 */
export const MEMORIAL_EXP_RATIO = 0.2
/** 膜拜给经验的等级上限(含) */
export const MEMORIAL_EXP_MAX_LEVEL = 134
/** 膜拜不再给经验的起始等级 */
export const MEMORIAL_NO_EXP_MIN_LEVEL = 135

/** 门派任务刷新星期(0=周日 … 6=周六):周二(2)/周六(6) */
export const SECT_QUEST_REFRESH_DAYS = [2, 6] as const

/**
 * 一键前往的落点(与 data/guide 的 `to` 同一约定):
 * 一级 tab 的路由名 + 二级页签 `?tab=`,BOSS 类再带 `?boss=<id>`。
 */
export interface DailyQuestGo {
  /** 路由名(见 router/index.ts) */
  name: string
  /** 该一级 tab 内的二级页签 key(?tab=) */
  tab?: string
  /** BOSS 专页的 id(?boss=,见 data/bossTypes 的 BOSS_TYPES) */
  boss?: string
}

export interface DailyQuestDef {
  id: string
  name: string
  /**
   * 入口(§15.1 的「入口」一列)。
   * 规格书写的是原作 UI 的路径;本作按 7-tab IA 收敛后,页签位置变了
   * (如 BOSS 类统一收在「战斗 · BOSS」、膜拜在「主页 · 日常」),故按本作
   * 实际入口写,与 `to` 的落点**逐字对应** —— 按钮跳到哪,这里就写哪。
   */
  entry: string
  /** 完成条件描述 */
  requirement: string
  /** 奖励描述(§15.4) */
  reward: string
  /** 对接的既有计数名 */
  counter: string
  /** 目标值 */
  target: number
  /**
   * 一键前往的落点。**只有真去别处做的任务才登记** —— 留在本页即可完成的
   * (登录即达 / 膜拜 / 新科试炼)不设,免得界面给出一个点了没用的按钮。
   * 落点只写路由与页签,跳法由界面统一走 router.push,不在此夹带动作。
   */
  to?: DailyQuestGo
  /**
   * 领取时**额外**发放的资源(§15.4「任务奖励一览」)。
   * 只登记本作已有真实 id 的项 —— §15.4 里的「道侣碎片」「法宝配件」本作尚无对应
   * 系统,不在此虚构 id(见文件末「待接」注)。
   * 未登记的项只发基础灵石:那些行的其余奖励(名声/侠义/装备/金币…)都由对应玩法
   * **自己**在结算时发放(如世界 BOSS 发名声+侠义、野外 BOSS 发侠义+混元天晶),
   * 领取日常时再发一次就是重复计。
   */
  bonus?: Record<string, number>
  /**
   * 本作未开放的系统所对应的日常:置灰、不可领、不计入可领数。
   * 组队副本已落地(2026-11-05),此机制留给将来确实未开的系统。
   */
  legacy?: boolean
}

export const DAILY_QUESTS: DailyQuestDef[] = [
  { id: 'q_daily', name: '每日任务', entry: '右上角', requirement: '登录即达', reward: '灵石、钻石、道侣碎片、法宝配件', counter: 'dailyLogin', target: 1, bonus: { zuanshi: 1 } },
  { id: 'q_highest_map', name: '地图冲最高层', entry: '战斗→诸域', requirement: '完成 1 次历练', reward: '灵石、阅历', counter: 'explores', target: 1, bonus: { yueli: 1 }, to: { name: 'adventure', tab: 'region' } },
  { id: 'q_personal_boss', name: '个人 BOSS', entry: '战斗→BOSS→个人首领', requirement: '讨伐 1 名首领', reward: '套装装备、洗髓丹、宝箱', counter: 'bossKills', target: 1, to: { name: 'adventure', tab: 'boss', boss: 'personal' } },
  { id: 'q_world_boss', name: '世界 BOSS', entry: '战斗→BOSS→世界 BOSS', requirement: '挑战 1 次世界 BOSS', reward: '名声、侠义', counter: 'worldBossKills', target: 1, to: { name: 'adventure', tab: 'boss', boss: 'world' } },
  { id: 'q_dungeon', name: '副本', entry: '战斗→秘境', requirement: '通关 1 座副本', reward: '套装装备、金币、修为', counter: 'secretClears', target: 1, to: { name: 'adventure', tab: 'secret' } },
  { id: 'q_tianji', name: '天机', entry: '战斗→BOSS→天机榜', requirement: '通过 1 关天机', reward: '天机值→技能书', counter: 'tianjiClears', target: 1, to: { name: 'adventure', tab: 'boss', boss: 'tianji' } },
  { id: 'q_heaven_tower', name: '天下第一楼', entry: '战斗→塔', requirement: '登楼 1 层', reward: '经验、金币、宝石、灵石', counter: 'heavenTowerClears', target: 1, to: { name: 'adventure', tab: 'tower' } },
  { id: 'q_memorial', name: '膜拜', entry: '主页→日常→膜拜', requirement: '膜拜 1 次', reward: '法宝/装备', counter: 'memorials', target: 1 },
  { id: 'q_quiz', name: '新科试炼', entry: '主页→日常→新科试炼', requirement: '交卷 1 次', reward: '文采值、灵石', counter: 'quizzes', target: 1 },
  { id: 'q_backup', name: '备份文件', entry: '设置→存档', requirement: '备份 1 次存档', reward: '灵石', counter: 'backups', target: 1, to: { name: 'settings' } },
  { id: 'q_aid', name: '社交援助次数', entry: '主页→坊市→客栈→帮道侣', requirement: '援助 1 次', reward: '侠义', counter: 'aidCount', target: 1, to: { name: 'market', tab: 'inn' } },
  { id: 'q_teamup', name: '组队副本', entry: '战斗→秘境→组队', requirement: '通关 1 次组队副本', reward: '灵石、道韵、装备', counter: 'teamups', target: 1, to: { name: 'adventure', tab: 'secret' } },
  { id: 'q_wild_boss', name: '野外 BOSS', entry: '战斗→BOSS→野外首领', requirement: '讨伐 1 只野外首领', reward: '侠义、混元天晶', counter: 'wildBossKills', target: 1, to: { name: 'adventure', tab: 'boss', boss: 'wild' } },
  { id: 'q_sect_forbidden', name: '门派禁地', entry: '战斗→BOSS→门派禁地', requirement: '通关 1 次门派禁地', reward: '威望、门贡、太一石', counter: 'sectForbiddenClears', target: 1, to: { name: 'adventure', tab: 'boss', boss: 'sect_forbidden' } },
  { id: 'q_inn', name: '客栈', entry: '主页→坊市→客栈', requirement: '在客栈花销 1 次', reward: '道侣碎片', counter: 'innVisits', target: 1, to: { name: 'market', tab: 'inn' } },
  { id: 'q_appraise', name: '鉴宝楼', entry: '主页→坊市→鉴宝楼', requirement: '鉴宝 1 次(资金充足才做)', reward: '随机档装备', counter: 'appraisals', target: 1, to: { name: 'market', tab: 'appraise' } },
  { id: 'q_kill3000', name: '打怪 3000 次', entry: '战斗→诸域', requirement: '累计打怪 3000 次', reward: '灵石、阅历', counter: 'battleWins', target: 3000, bonus: { yueli: 1 }, to: { name: 'adventure', tab: 'region' } },
  { id: 'q_memorial_exp', name: '膜拜经验加成', entry: '主页→日常→膜拜', requirement: '领取 1 次膜拜经验', reward: '当前升级所需经验的 20%', counter: 'memorialExpClaims', target: 1 }
]

export function dailyQuestById(id: string): DailyQuestDef | undefined {
  return DAILY_QUESTS.find((q) => q.id === id)
}

/**
 * 膜拜经验(§15.2):
 *   ≤134 级 → 当前升级所需经验的 20%(expReq 的 0.2);
 *   ≥135 级 → 不再给经验(返回 0,仅法宝/装备)。
 * 纯函数,不写账;发奖由调用端落 player.gainExp。
 */
export function memorialExpReward(level: number, expReq: GNum): GNum {
  if (!Number.isFinite(level) || level >= MEMORIAL_NO_EXP_MIN_LEVEL) return gn(0)
  return gnMulN(expReq, MEMORIAL_EXP_RATIO)
}

/** 膜拜是否给经验(供 UI 提示) */
export function memorialGivesExp(level: number): boolean {
  return Number.isFinite(level) && level <= MEMORIAL_EXP_MAX_LEVEL
}

/** 门派任务今日是否刷新(周二/周六) */
export function sectQuestRefreshesOn(weekday: number): boolean {
  return (SECT_QUEST_REFRESH_DAYS as readonly number[]).includes(weekday)
}

// ── 待接(本项目尚未开放的系统所涉奖励,不虚构 id)──────────────
// · 道侣碎片:道侣系统未做(见 ROADMAP「已明确裁剪」),q_daily / q_inn 的该项奖励暂缺。
// · 法宝配件:法宝成长链未做(§6),q_daily 的该项奖励暂缺。
// · 组队副本(q_teamup):已落地(见 core/teamDungeon 与 components/TeamDungeonPanel),
//   teamups 由通关时真实写入,不再是 legacy。
// 以上均保留数据位、不删行,待对应系统落地后再各自接上产出。

