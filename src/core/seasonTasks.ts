// 战令任务的**唯一出口**:把「进度 / 达成 / 已领」拼成两栏视图,界面与服务端同源复用。
//
// 定位:任务的进度读法与视图拼装只在这里做一遍。
//   · 视图是**只读** store(计数基线 + 计数器),不自算落地;
//   · 领取的落地(改 store + 经 accrue 记经验)在 stores/season.claimTask,本模块不自行发经验;
//   · 日 / 周口径复用 core/daily 的北京日号与周号(唯一时区源),不另造第二套。

import { SEASON_DAILY_TASKS, SEASON_WEEKLY_TASKS, type SeasonTaskDef } from '@/data/seasonTasks'
import { useSeason } from '@/stores/season'

/** 一行的渲染数据(进度 / 达成 / 已领) */
export interface SeasonTaskRow {
  def: SeasonTaskDef
  /** 当前进度(截到 target 封顶) */
  progress: number
  target: number
  done: boolean
  claimed: boolean
}

/** 战令任务视图(每日 / 每周两栏) */
export interface SeasonTaskView {
  daily: SeasonTaskRow[]
  weekly: SeasonTaskRow[]
}

/**
 * 读战令任务视图。
 * 进度按**当前北京日 / 周**对齐(见 stores/season.taskProgressOf):store 记的基线属于别的
 * 周期时按 0 计 —— 与 claimTask 的裁定同口径,界面不虚报。
 */
export function readSeasonTaskView(now: number): SeasonTaskView {
  const s = useSeason()
  const toRows = (defs: SeasonTaskDef[]): SeasonTaskRow[] =>
    defs.map((def) => {
      const progress = s.taskProgressOf(def, now)
      return {
        def,
        progress,
        target: def.target,
        done: progress >= def.target,
        claimed: s.claimedTasks.includes(def.id),
      }
    })
  return { daily: toRows(SEASON_DAILY_TASKS), weekly: toRows(SEASON_WEEKLY_TASKS) }
}
