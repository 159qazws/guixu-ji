// 境界巩固:破境成功之后的那一段。
//
// 为什么要有这一段:
//   破境原本是「成了 → 境界+1 → 继续攒修为」,成功后没有任何**当下的手感**,
//   新境界像一个数字直接跳过去。巩固把「新境未稳」做成一段可玩的短程:
//   破境成功后先落一个「未稳」标记,按**既有的三个计数器**做几件事,把它坐稳。
//
// 纪律:
//   · 不新造计数器 —— 三件事全读 game.counters 里既有的键(battleWins / bossKills / secretClears),
//     进度用「破境那一刻的快照」做基线,与战令任务同一种算法。
//   · 不挂第二套加成 —— 未稳固只在**破境率**上减一档(见 core/btConsolidate 的 consolidationRatePenalty),
//     稳固成功只发一封邮件(与赛季/讨伐同一发奖出口)。
//   · 不是硬门:稳固没做完照样能再破境,只是赢面少一档。不给玩家一道必须清的任务墙。

import type { MailAttachment } from '@/core/mail/attachments'

export interface ConsolidateTaskDef {
  id: string
  name: string
  desc: string
  /** 复用 game.counters 的既有键,不新造 */
  counter: string
  target: number
}

/** 三件事里做两件即可 —— 任何一条走不通都不至于把人堵死 */
export const CONSOLIDATE_NEED = 2

/** 未稳固时,下一次小关破境的赢面折损(百分点) */
export const CONSOLIDATE_RATE_PENALTY = 0.04

export const CONSOLIDATE_TASKS: ConsolidateTaskDef[] = [
  {
    id: 'ct_battle',
    name: '历战三场',
    desc: '新境初成,先以实战磨去浮气。',
    counter: 'battleWins',
    target: 3
  },
  {
    id: 'ct_boss',
    name: '斩妖一头',
    desc: '以杀止躁,气血自归其位。',
    counter: 'bossKills',
    target: 1
  },
  {
    id: 'ct_secret',
    name: '探秘一窟',
    desc: '到险处走一遭,才知新境深浅。',
    counter: 'secretClears',
    target: 1
  }
]

/** 坐稳之后的一次性犒赏(走邮件,与赛季领奖同一出口) */
export const CONSOLIDATE_REWARD: MailAttachment[] = [
  { type: 'currency', id: 'lingshi', n: 30 },
  { type: 'pill', id: 'p_juqi', n: 1 }
]

export function consolidateTaskById(id: string): ConsolidateTaskDef | undefined {
  return CONSOLIDATE_TASKS.find((t) => t.id === id)
}
