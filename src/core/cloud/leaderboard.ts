import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR, SUB_NAMES, realmDef } from '@/data/realms'
import { usePlayer } from '@/stores/player'
import { useTower } from '@/stores/tower'
import type { LeaderboardEntry, LeaderboardMetric } from './types'

// 榜单数据组装:从本地各 store 取「上榜三值」,并做客户端排序/取最优。
// 只读派生值,不写任何 store —— 云功能不改玩法数值。

export interface LocalScore {
  name: string
  towerFloor: number
  power: number
  realmIdx: number
}

/** 境界序号:大境界 × 每阶层数 + 当前层(与顶栏 Lv 同一口径) */
export function realmIndex(major: number, sub: number): number {
  return Math.max(0, major | 0) * SUB_PER_MAJOR + Math.max(0, sub | 0)
}

export function buildLocalScore(): LocalScore {
  const player = usePlayer()
  const tower = useTower()
  return {
    name: player.name,
    towerFloor: Math.max(0, Math.floor(tower.topFloor)),
    power: Math.max(0, Math.floor(player.power)),
    realmIdx: realmIndex(player.major, player.sub)
  }
}

export function metricValue(score: LocalScore, metric: LeaderboardMetric): number {
  if (metric === 'tower') return score.towerFloor
  if (metric === 'power') return score.power
  return score.realmIdx
}

export interface RankInput {
  userId: string
  name: string
  value: number
  /** 附注用:该玩家战力 / 境界实值(缺省 0;与榜别无关) */
  power?: number
  realmIdx?: number
}

/** 客户端排序:数值降序;同值按 userId 稳定排序(不打乱、可复现),再赋 rank */
export function rankEntries(entries: RankInput[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => b.value - a.value || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
    .map((e, i) => ({
      rank: i + 1, userId: e.userId, name: e.name, value: e.value,
      power: e.power ?? 0, realmIdx: e.realmIdx ?? 0
    }))
}

/**
 * 境界序号 → 可读境界名(「金丹·三层」)。与服务端 METRICS.realm 同一条序号口径
 * (realmIndex 的逆运算),越界的脏值夹到最高大境,不抛错。
 */
export function realmLabelOf(realmIdx: number): string {
  const idx = Math.max(0, Math.floor(realmIdx || 0))
  const major = Math.min(MAX_MAJOR, Math.floor(idx / SUB_PER_MAJOR))
  const sub = idx - major * SUB_PER_MAJOR
  const def = realmDef(major)
  const subName = SUB_NAMES[Math.min(sub, SUB_NAMES.length - 1)] ?? ''
  return def ? `${def.name}·${subName}` : '凡尘'
}

/** 榜单里的最佳一条(空榜返回 null) */
export function bestEntry(entries: LeaderboardEntry[]): LeaderboardEntry | null {
  if (entries.length === 0) return null
  return entries.reduce((best, e) => (e.value > best.value ? e : best))
}
