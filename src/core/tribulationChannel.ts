// 引劫读条:仅大关。给「引劫」这一下以实感 —— 入定 N 秒方成,可中断、中断全额退回。
//
// 纯时长/进度函数在此;真正的「启动扣费 / 结算渡劫 / 中断退回」编排在 core/breakthrough.ts,
// 与 attemptBreakthrough 共用同一个 settleMajorBreakthrough,不另造第二套渡劫口径。
// 结算时点由 core/tick.ts 在**客户端**分支(!quiet)按绝对时刻判定 —— 服务端 quiet 不结算,
// 避双发(与 settleEggHatch 同一范式)。离线期间读条按绝对时间自然推进。

import { TRIB_CHANNEL_BASE_SEC, TRIB_CHANNEL_MAX_SEC, TRIB_CHANNEL_PER_MAJOR } from '@/data/constants'

/** 入定引劫的状态(存于 player 分片;坏档由 sanitize 自愈) */
export interface TribChannelState {
  /** 引的是哪一境的劫:渡劫所得按「渡这一劫时的境界」判定,故先记下 */
  fromMajor: number
  /** 入定起点(ms) */
  startedAt: number
  /** 需读满的秒数 */
  needSec: number
  /** 启动时已扣的灵气(中断时全额退回) */
  qiPaid: number
  /** 启动时已扣的仙元力(中断时全额退回;0 = 本关不设) */
  yuanPaid: number
}

/** 引劫读条时长:随境界线性增,封顶 */
export function channelDurationSec(major: number): number {
  return Math.min(TRIB_CHANNEL_MAX_SEC, TRIB_CHANNEL_BASE_SEC + TRIB_CHANNEL_PER_MAJOR * Math.max(0, major))
}

/** 读条进度 0..1(按绝对时刻) */
export function channelProgress(ch: { startedAt: number; needSec: number }, now: number): number {
  if (ch.needSec <= 0) return 1
  return Math.min(1, Math.max(0, (now - ch.startedAt) / (ch.needSec * 1000)))
}

/** 读条剩余秒数 */
export function channelLeftSec(ch: { startedAt: number; needSec: number }, now: number): number {
  return Math.max(0, ch.needSec - (now - ch.startedAt) / 1000)
}
