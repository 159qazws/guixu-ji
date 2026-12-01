import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { TOWERS, TRIAL_TOWER_MAX_BATTLES, type TowerReward } from '@/data/towers'
import { dayNumberOf } from '@/core/daily'

// 五塔分片:持久化「每塔进度」(per-tower),会话态(当前层/最近一战)不落盘。
//
// 进度字段:
//   topFloor   —— 历史最高通关层(永久进度,§11「通关层数是永久进度」);
//   dailyTop   —— 今日最高层(仅 daily-free 塔用;跨日免费重置);
//   day        —— dailyTop 所属日界(core/daily 的 UTC 日号,全项目唯一日界);
//   battles    —— 试剑涯累计场次(500 触顶)。
//
// 坏档自愈:读档即洗(见 sanitize),与 tower/daily 分片同一挂钩点。

export interface TowerProgress {
  topFloor: number
  dailyTop: number
  day: number
  battles: number
}

/** 一战的界面反馈 */
export interface TowerFightFeedback {
  at: number
  towerId: string
  floor: number
  win: boolean
  firstClear: boolean
  reward: TowerReward
  /** 本战实得灵石(已折数值,供飘字) */
  stone: number
  gemGained: string
  equipGained: boolean
  /** 败退后回到的层(仅败战有) */
  retreatedTo?: number
}

function emptyProgress(): TowerProgress {
  return { topFloor: 0, dailyTop: 0, day: 0, battles: 0 }
}

export const useTowers = defineStore('towers', () => {
  /** 每塔进度;未玩过的塔惰性补空 */
  const progress = ref<Record<string, TowerProgress>>({})
  /** 试剑涯门票(聚宝阁以 TRIAL_TOWER_TICKET_WENCAI 文采值兑换,此处计数) */
  const trialTickets = ref(0)

  // —— 会话态(不落盘) ——
  const session = ref<{ towerId: string; floor: number } | null>(null)
  const lastFeedback = ref<TowerFightFeedback | null>(null)

  function stateOf(towerId: string): TowerProgress {
    const cur = progress.value[towerId]
    if (cur) return cur
    const fresh = emptyProgress()
    progress.value = { ...progress.value, [towerId]: fresh }
    return fresh
  }

  /** 跨日推进:daily-free 塔的今日进度归零(免费重置) */
  function ensureDaily(now: number = Date.now()) {
    const day = dayNumberOf(now)
    const next: Record<string, TowerProgress> = { ...progress.value }
    for (const t of TOWERS) {
      const s = next[t.id] ?? emptyProgress()
      if (t.resetRule === 'daily-free' && s.day !== day) {
        next[t.id] = { ...s, dailyTop: 0, day }
      } else if (!next[t.id]) {
        next[t.id] = s
      }
    }
    progress.value = next
  }

  /** 记一层通关:topFloor 单调;daily-free 塔同步抬今日进度 */
  function markClear(towerId: string, floor: number, now: number = Date.now()): boolean {
    const f = Math.floor(floor)
    if (!Number.isFinite(f) || f < 1) return false
    const s = stateOf(towerId)
    const first = f > s.topFloor
    const day = dayNumberOf(now)
    const dailyTop = s.day === day ? Math.max(s.dailyTop, f) : f
    const next: TowerProgress = {
      topFloor: first ? f : s.topFloor,
      dailyTop,
      day,
      battles: s.battles
    }
    progress.value = { ...progress.value, [towerId]: next }
    return first
  }

  /** 试剑涯:记一场(返回记后的场次)。上限由 core 判定,此处只记账。 */
  function noteBattle(towerId: string): number {
    const s = stateOf(towerId)
    const battles = Math.min(TRIAL_TOWER_MAX_BATTLES, s.battles + 1)
    progress.value = { ...progress.value, [towerId]: { ...s, battles } }
    return battles
  }

  function setSession(towerId: string, floor: number) {
    session.value = Number.isFinite(floor) && floor >= 1 ? { towerId, floor: Math.floor(floor) } : null
  }
  function clearSession() { session.value = null }
  function setFeedback(fb: TowerFightFeedback | null) { lastFeedback.value = fb }

  function addTicket(n = 1) { trialTickets.value = Math.max(0, Math.floor(trialTickets.value + n)) }
  function spendTicket(n = 1): boolean {
    if (trialTickets.value < n) return false
    trialTickets.value -= n
    return true
  }

  /** 坏档自愈:进度逐字段夹回合法区间;未知塔 id 丢弃;门票非负整数 */
  function sanitize() {
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    const known = new Set(TOWERS.map((t) => t.id))
    if (!progress.value || typeof progress.value !== 'object') progress.value = {}
    const out: Record<string, TowerProgress> = {}
    for (const [id, raw] of Object.entries(progress.value)) {
      if (!known.has(id) || !raw || typeof raw !== 'object') continue
      const r = raw as TowerProgress
      out[id] = {
        topFloor: int0(r.topFloor),
        dailyTop: int0(r.dailyTop),
        day: int0(r.day),
        battles: Math.min(TRIAL_TOWER_MAX_BATTLES, int0(r.battles))
      }
      // dailyTop 不许低于 0 也不许超过该塔上限
      const cap = TOWERS.find((t) => t.id === id)!.maxFloor
      out[id].topFloor = Math.min(cap, out[id].topFloor)
      out[id].dailyTop = Math.min(cap, Math.max(out[id].dailyTop, 0))
    }
    progress.value = out
    trialTickets.value = int0(trialTickets.value)
    if (session.value && (typeof session.value.towerId !== 'string' || !Number.isFinite(session.value.floor))) {
      session.value = null
    }
  }

  return {
    progress, trialTickets, session, lastFeedback,
    stateOf, ensureDaily, markClear, noteBattle, setSession, clearSession, setFeedback,
    addTicket, spendTicket, sanitize
  }
}, {
  persist: {
    ...persistConfig('towers'),
    // 会话态不落盘:重开从各自 checkpoint 起,永久进度仍在
    pick: ['progress', 'trialTickets'],
    afterHydrate: () => { useTowers().sanitize() }
  }
})
