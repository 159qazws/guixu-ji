// 境界巩固:破境成功后的短程收尾。唯一出口都在这里。
//
// 账目:
//   · 破境成功 → beginConsolidation() 立「未稳」并按当时 counters 建基线;
//   · 面板只读 readConsolidation()(进度 = counters − 基线,截到目标);
//   · 未稳固 → consolidationRatePenalty() 给 core/breakthrough 减一档赢面;
//   · claimConsolidation() 发一封犒赏邮件并清掉未稳标记(失败不发、白点不消)。
//
// 不新造计数器、不新造发奖途径 —— 与战令任务同一种「基线算增量」算法,与赛季同一条邮件出口。

import { CONSOLIDATE_NEED, CONSOLIDATE_RATE_PENALTY, CONSOLIDATE_REWARD, CONSOLIDATE_TASKS } from '@/data/btConsolidate'
import { newMail } from './mail/mailbox'
import { useGame } from '@/stores/game'
import { useMail } from '@/stores/mail'
import { usePlayer } from '@/stores/player'

export interface ConsolidateRow {
  id: string
  name: string
  desc: string
  counter: string
  target: number
  progress: number
  done: boolean
}

export interface ConsolidateView {
  /** 新境是否尚未坐稳 */
  unstable: boolean
  /** 已完成件数 */
  done: number
  /** 做满几件算坐稳 */
  need: number
  rows: ConsolidateRow[]
  /** 坐稳后的一次性犒赏(界面展示用) */
  reward: typeof CONSOLIDATE_REWARD
}

/**
 * 立「新境未稳」:破境成功后由 core/breakthrough 调。
 * 已处于未稳状态时**只保留原进度** —— 连破两境不该把上一境的进度清零。
 */
export function beginConsolidation(): void {
  const player = usePlayer()
  if (player.btUnstable) return
  player.btUnstable = true
  player.btConsolidateBase = { ...useGame().counters }
  player.btConsolidateDone = []
}

/** 未稳固时对破境率的折损(稳固即 0) */
export function consolidationRatePenalty(): number {
  return usePlayer().btUnstable ? CONSOLIDATE_RATE_PENALTY : 0
}

/** 巩固面板读数(纯派生,不写任何字段) */
export function readConsolidation(): ConsolidateView {
  const player = usePlayer()
  const counters = useGame().counters
  const rows = CONSOLIDATE_TASKS.map((t): ConsolidateRow => {
    const base = player.btConsolidateBase[t.counter] ?? 0
    const cur = counters[t.counter] ?? 0
    const progress = Math.max(0, Math.min(t.target, cur - base))
    return { ...t, progress, done: progress >= t.target }
  })
  return {
    unstable: player.btUnstable,
    done: rows.filter((r) => r.done).length,
    need: CONSOLIDATE_NEED,
    rows,
    reward: CONSOLIDATE_REWARD
  }
}

/**
 * 坐稳:达成 need 件即发犒赏并清标记。
 * 未达则拒绝且**一分不动**(不发信、不消标记) —— 面板说的「还差一件」就是真差一件。
 */
export function claimConsolidation(now: number = Date.now()): { ok: boolean; reason: string; mailId?: string } {
  const player = usePlayer()
  if (!player.btUnstable) return { ok: false, reason: '新境本已坐稳' }
  const view = readConsolidation()
  if (view.done < view.need) return { ok: false, reason: `尚差 ${view.need - view.done} 件` }
  const mailId = `bt_consolidate_${player.major}_${now}`
  const built = newMail(
    {
      title: `境界巩固 · ${player.realmName}`,
      body: `道友于「${player.realmName}」坐稳道基,谨奉一份薄礼,请点领取入袋。`,
      attachments: [...CONSOLIDATE_REWARD]
    },
    { now, id: mailId }
  )
  if (!built.ok) return { ok: false, reason: built.reason }
  player.btUnstable = false
  player.btConsolidateBase = {}
  player.btConsolidateDone = []
  useMail().pushLocalMail(built.mail)
  return { ok: true, reason: '', mailId }
}
