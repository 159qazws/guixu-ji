import type { CombatantSnap, CombatResult, CombatSkill, StatMods } from '@/types'
import type { RandomService } from '@/utils/random'
import type { GNum } from '@/utils/gnum'
import { resolveCombat } from './combat'
import { celestialFoeCaliber, worldFoeSnap } from './gauntlet'
import { buildPlayerSnap } from './playerSnap'
import { stoneByTier } from './formulas'
import {
  ARENA_MAX_RANK, ARENA_PROMOTE_FAME, ARENA_PROMOTE_STONE_N, ARENA_STARS_PER_RANK,
  arenaRankByIndex, type ArenaRankDef
} from '@/data/tianjiArena'

// 天机之争的造敌与结算内核(擂台段位赛)。
//
// 造敌**只走既有唯一出口**:celestialFoeCaliber(锚点 + 道之理解判定)→ worldFoeSnap
// (三维按 shape 折算)。故擂台上所见即所打,与天机榜 / 塔 / 远征同一份口径;
// 判定随你的构筑厚度走 —— 堆得越厚,镜中敌影越有备而来(与天界同律)。
//
// 段位升/降只认**净胜星**:胜 +1 星,负 -1 星;满 ARENA_STARS_PER_RANK 升一段并清零,
// 见负则跌,地板(0 星)不再跌穿。这一段是纯函数,store 只负责记账。

/**
 * 敌影锚点阶 = 你的境界阶 + 1(与 bossAnchorTier 同口径:offset 0 即「同境界圆满者」,
 * tierToMajor 后不触发压制)+ 本段偏移,封顶 12 阶(大罗上限)。
 */
export function arenaAnchorTier(playerMajor: number, rankIndex: number): number {
  const r = arenaRankByIndex(rankIndex)
  return Math.min(12, Math.max(1, Math.floor(playerMajor) + 1 + r.tierOffset))
}

/** 镜影的身段招式(两式,与天机守关者同带,但名号另起) */
const MIRROR_SKILLS: CombatSkill[] = [
  { name: '窥心一击', mult: 1.9, rate: 0.38 },
  { name: '镜花水月', mult: 2.2, rate: 0.2 }
]

/** 本段敌影(与天机榜/远征同一造敌出口,不另写一份) */
export function arenaFoeOf(
  rankIndex: number, playerMajor: number, playerMods: StatMods
): CombatantSnap {
  const r: ArenaRankDef = arenaRankByIndex(rankIndex)
  const tier = arenaAnchorTier(playerMajor, rankIndex)
  const { ref, judgement } = celestialFoeCaliber(playerMajor, playerMods, tier)
  return worldFoeSnap(
    {
      name: `天机镜影 · ${r.name}`, icon: '🪞',
      atkR: r.atkR, defR: r.defR, hpR: r.hpR, speed: 1, skills: MIRROR_SKILLS
    },
    ref, 1, judgement
  )
}

export interface ArenaOutcome {
  win: boolean
  result: CombatResult
  rankIndex: number
  stars: number
  promoted: boolean
  /** 已至顶段仍胜,无段可升 */
  atCeiling: boolean
  foeName: string
}

/**
 * 一场擂台赛。造敌 → 解算 → 只推进段位读数(奖赏由调用方按 promote/win 走 store 出口)。
 * rng 由调用方注入,便于测试复现。
 */
export function runArenaMatch(
  rankIndex: number, stars: number, playerMajor: number, playerMods: StatMods,
  rng: RandomService
): ArenaOutcome {
  const foe = arenaFoeOf(rankIndex, playerMajor, playerMods)
  const result = resolveCombat(buildPlayerSnap(), foe, rng)
  const step = starStep(rankIndex, stars, result.win)
  return {
    win: result.win,
    result,
    rankIndex: step.rankIndex,
    stars: step.stars,
    promoted: step.promoted,
    atCeiling: step.atCeiling,
    foeName: foe.name
  }
}

/** 净胜星推进:胜 +1(满星升段清零),负 -1(地板 0 星不跌穿) */
export function starStep(
  rankIndex: number, stars: number, win: boolean
): { rankIndex: number; stars: number; promoted: boolean; atCeiling: boolean } {
  let r = Math.min(ARENA_MAX_RANK, Math.max(0, Math.floor(rankIndex)))
  let s = Math.max(0, Math.floor(stars))
  if (win) {
    s += 1
    if (s >= ARENA_STARS_PER_RANK) {
      if (r >= ARENA_MAX_RANK) {
        // 已至顶段:星级封在满星,不再溢出
        return { rankIndex: r, stars: ARENA_STARS_PER_RANK, promoted: false, atCeiling: true }
      }
      return { rankIndex: r + 1, stars: 0, promoted: true, atCeiling: false }
    }
    return { rankIndex: r, stars: s, promoted: false, atCeiling: false }
  }
  s -= 1
  if (s < 0) {
    if (r <= 0) return { rankIndex: 0, stars: 0, promoted: false, atCeiling: false }
    // 跌一段,星级回到满星差一(留一点缓冲,不至一败涂地)
    return { rankIndex: r - 1, stars: ARENA_STARS_PER_RANK - 1, promoted: false, atCeiling: false }
  }
  return { rankIndex: r, stars: s, promoted: false, atCeiling: false }
}

/** 本段一场胜的名声(计入天机值) */
export function arenaFameOf(rankIndex: number, win: boolean): number {
  if (!win) return 0
  return arenaRankByIndex(rankIndex).fame
}

/** 本段一场胜的灵石(走唯一成长尺 stoneByTier) */
export function arenaStoneOf(rankIndex: number, playerMajor: number, win: boolean): GNum {
  if (!win) return stoneByTier(Math.min(12, Math.max(1, Math.floor(playerMajor))), 0)
  const n = arenaRankByIndex(rankIndex).stoneN
  const tier = Math.min(12, Math.max(1, Math.floor(playerMajor)))
  return stoneByTier(tier, n)
}

/** 升段额外奖:名声 + 灵石(都走既有尺) */
export function arenaPromoteReward(playerMajor: number): { fame: number; stone: GNum } {
  const tier = Math.min(12, Math.max(1, Math.floor(playerMajor)))
  return { fame: ARENA_PROMOTE_FAME, stone: stoneByTier(tier, ARENA_PROMOTE_STONE_N) }
}
