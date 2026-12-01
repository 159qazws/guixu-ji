// 每日循环底座:签到与新科试炼共用的「日」。
//
// 时区口径:**固定北京时间(UTC+8)** —— 全项目唯一,谁都不许另造第二套
// (设备本地零点 / UTC / 时辰格子都不行)。这样所有玩家不论身处何地,
// 都在北京时间 0 点同一刻换日、同一刻刷 BOSS、同一刻重置周次数,
// 也就堵掉了「改设备时区/系统时间换早一天奖励」这种口子。
//
// rolloverDaily 是**纯函数**:只读状态快照、只回结论,不写任何 store。
// 由 stores/daily 在启动 / 用户手势路径调用,再按返回值重置自己的进度 ——
// 跨日判定与状态落账分开,才测得出「23:59 领过、00:00 又可领」这种边界。

export const DAY_MS = 86_400_000

/** 北京时间相对 UTC 的偏移(UTC+8):全项目唯一的时区源 */
export const TZ_OFFSET_MS = 8 * 3_600_000

/**
 * 北京钟面:把真实时刻整体前移 8 小时,再用 getUTC* 读它 ——
 * 读出的年月日时分与星期即北京时间的对应字段(不依赖设备时区)。
 */
export function beijingClock(now: number): Date {
  return new Date(now + TZ_OFFSET_MS)
}

/** 北京时间的钟点(0~23) */
export function beijingHour(now: number): number {
  return beijingClock(now).getUTCHours()
}

/** 北京时间的星期(0=周日 … 6=周六) */
export function beijingWeekday(now: number): number {
  return beijingClock(now).getUTCDay()
}

/** 某个北京日编号对应的起点(真实时刻,即北京 00:00) */
export function dayStartOf(day: number): number {
  return day * DAY_MS - TZ_OFFSET_MS
}

/** 某个北京日编号对应的星期(0=周日 … 6=周六) */
export function weekdayOfDay(day: number): number {
  return new Date(day * DAY_MS).getUTCDay()
}

/** 北京日编号:同一北京日内必得同值,跨北京 0 点进位 */
export function dayNumberOf(now: number): number {
  return Math.floor((now + TZ_OFFSET_MS) / DAY_MS)
}

/** 今日北京日编号(便捷封装;需要注入时钟的测试请走 dayNumberOf) */
export function todayNumber(): number {
  return dayNumberOf(Date.now())
}

/** 一周的北京日数 */
export const WEEK_DAYS = 7

/**
 * 北京周号(以周一为一周之始):同一北京周内必得同值,跨周一 0 点进位。
 * 日号 0 = 1970-01-01(周四),周一对应 day % 7 === 4,故以 (day - 4) 整除得周号。
 * 供战令周任务这类「按周重开」的口径取用(与 dayNumberOf 同一时区源,不另造第二套)。
 */
export function weekNumberOf(now: number): number {
  return Math.floor((dayNumberOf(now) - 4) / WEEK_DAYS)
}

export interface DailyRolloverState {
  /** 签到上次领取日(北京日数);0 = 此生从未领取 */
  signinDay: number
  /** 当前这份答卷所属日(北京日数);0 = 尚未开过卷 */
  quizDay: number
}

export interface DailyRolloverResult {
  /** 当前北京日 */
  day: number
  /** 签到是否已进入可领的新一天(从未领取的首日也算) */
  signinNewDay: boolean
  /** 答题是否已进入新一天(旧日那份卷作废,需重抽重开) */
  quizNewDay: boolean
}

/**
 * 跨日检测(纯函数,不写 store)。
 * 两边分别给结论:签到不重置任何累计值(断签不罚,按累计领取),
 * 只有答题需要在 quizNewDay 时由 store 重抽卷子。
 */
export function rolloverDaily(state: DailyRolloverState, now: number): DailyRolloverResult {
  const day = dayNumberOf(now)
  return {
    day,
    signinNewDay: state.signinDay !== day,
    quizNewDay: state.quizDay !== day
  }
}

// ---------- §20.1 每日重置点 ----------
// 时间口径一律取北京时间(本文件的 beijingClock / beijingHour / beijingWeekday),
// 不新造第二套时区源。各重置点的落账由对应分片自行完成,这里只给「到点没到点」的判定。

/** §20.1 野外 BOSS 刷新星期(北京时间:周一=1 / 周五=5) */
export const FIELD_BOSS_REFRESH_WEEKDAYS: readonly number[] = [1, 5]
/** §20.1 门派任务刷新星期(北京时间:周二=2 / 周六=6) */
export const SECT_TASK_REFRESH_WEEKDAYS: readonly number[] = [2, 6]

/** 该星期是否野外 BOSS 刷新日(周一/周五) */
export function fieldBossRefreshesOn(weekday: number): boolean {
  return FIELD_BOSS_REFRESH_WEEKDAYS.includes(weekday)
}

/** 该星期是否门派任务刷新日(周二/周六) */
export function sectTaskRefreshesOn(weekday: number): boolean {
  return SECT_TASK_REFRESH_WEEKDAYS.includes(weekday)
}

/** 每周一 00:00(北京):丹药服用次数(每周上限 3,§9.3)重置 */
export function isWeeklyPillReset(prevDay: number, now: number): boolean {
  return prevDay !== dayNumberOf(now) && beijingWeekday(now) === 1
}

export interface DailyResetPoints {
  /** 00:00:日常任务/打怪次数 3000/签到/魔神商店/野外 BOSS 次数/膜拜 */
  daily: boolean
  /** 00:00:世界 BOSS 次数重置(每自然日 1 次) */
  worldBoss: boolean
  /** 周一/周五:野外 BOSS 刷新 */
  fieldBoss: boolean
  /** 周二/周六:门派任务刷新 */
  sectTask: boolean
  /** 每周一 00:00:丹药服用次数 */
  pillWeekly: boolean
}

/** §20.1 全部重置点的一次性判定(纯函数;prevDay = 上次所在的北京日号) */
export function dailyResetPoints(now: number, prevDay: number): DailyResetPoints {
  const weekday = beijingWeekday(now)
  return {
    daily: prevDay !== dayNumberOf(now),
    worldBoss: prevDay !== dayNumberOf(now),
    fieldBoss: fieldBossRefreshesOn(weekday),
    sectTask: sectTaskRefreshesOn(weekday),
    pillWeekly: isWeeklyPillReset(prevDay, now)
  }
}
