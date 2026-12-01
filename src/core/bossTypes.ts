import type { CombatantSnap, SectTier } from '@/types'
import type { RandomService } from '@/utils/random'
import { beijingWeekday, dayNumberOf } from './daily'
import { runGauntlet, type GauntletReport } from './gauntlet'
import {
  SECT_FORBIDDEN_LOCK_DAYS, TIANJI_HEAL_BETWEEN, TIANJI_NO_YUAN_RECOVER,
  WILD_BOSS_DAYS
} from '@/data/bossTypes'

// BOSS 玩法的时间/规则纯函数层(§12):
//   · 世界 BOSS 整日单场(每自然日 1 次,北京 0 点重置;期次键见 core/worldBoss.worldCycleId);
//   · 野外 BOSS 周一/周五刷新(北京日);
//   · 门派禁地叛门封锁;
//   · 天机「每关不回血回蓝」;
//   · 禁法 BOSS 难度随击杀递增。
// 一律纯函数,不写 store;战斗结果复用 gauntlet 管线。

/** 野外 BOSS 今日是否刷新(周一/周五,北京日) */
export function wildBossRefreshesOn(now: number): boolean {
  return (WILD_BOSS_DAYS as readonly number[]).includes(beijingWeekday(now))
}

/** 叛门封锁:距叛门日不足 SECT_FORBIDDEN_LOCK_DAYS 天则禁打(§12) */
export function sectForbiddenLocked(defectedAtDay: number, now: number): boolean {
  if (!Number.isFinite(defectedAtDay) || defectedAtDay <= 0) return false
  return dayNumberOf(now) - Math.floor(defectedAtDay) < SECT_FORBIDDEN_LOCK_DAYS
}

/** 禁法 BOSS:难度随击杀次数线性递增(倍率 = 1 + kills × STEP) */
export const FORBIDDEN_BOSS_KILL_STEP = 0.1
export function forbiddenBossPower(kills: number): number {
  const k = Math.max(0, Math.floor(kills))
  return 1 + k * FORBIDDEN_BOSS_KILL_STEP
}

// ---------- 门派禁地守层者(§8.4 三轴之「禁地难打程度」) ----------
//
// 禁地三轴里「难打程度」原先只有数据表头一句注释,没有任何字段落地 ——
// 于是「闯过此层」变成点一下层数 +1。此处给它一条可算的曲线:
//   基准随梯队(初级 < 中级 < 高级),再由首层到末层线性加厚。
// 强度一律以**相对天界锚点的加码**表达(喂给 worldFoeSnap 的 escalation),
// 与塔 / 秘境 / 六类 BOSS 同一条曲线,不另立公式。

/** 各梯队禁地的基准难度(守层者相对天界锚点的加码) */
const FORBIDDEN_BASE_BY_TIER: Record<SectTier, number> = { 初级: 0.85, 中级: 1, 高级: 1.15 }
/** 由首层到末层的强度增幅(相对基准):末层 = 基准 ×(1 + 此值) */
export const FORBIDDEN_DEPTH_GROWTH = 0.4

/**
 * 禁地第 floorIdx 层(0 基)守层者的强度加码 = 梯队基准 ×(1 + 增幅 × 层深占比)。
 * 末层封顶在基准 ×(1 + FORBIDDEN_DEPTH_GROWTH),层深占比按 maxFloor 归一 ——
 * 36 层与 110 层的禁地因此都是「由浅入深」,而非长的更难。
 */
export function forbiddenFloorEscalation(floorIdx: number, maxFloor: number, tier: SectTier): number {
  const base = FORBIDDEN_BASE_BY_TIER[tier] ?? 1
  const span = Math.max(1, maxFloor - 1)
  const depth = Math.min(1, Math.max(0, floorIdx) / span)
  return base * (1 + FORBIDDEN_DEPTH_GROWTH * depth)
}

/** 天机规则(§12.2):每关不回血、不回蓝 */
export interface TianjiRules {
  healBetweenPct: number
  noYuanRecover: boolean
}
export function tianjiRules(): TianjiRules {
  return { healBetweenPct: TIANJI_HEAL_BETWEEN, noYuanRecover: TIANJI_NO_YUAN_RECOVER }
}

export interface TianjiReport extends GauntletReport {
  /** 关间是否回血(恒 false) */
  recoverBetween: boolean
  /** 关间是否回蓝(恒 false) */
  yuanRecoverBetween: boolean
}

/**
 * 跑一场天机连关:关间 healBetweenPct = 0 —— 上一关残血原样带进下一关;
 * 真元在 gauntlet 中本就不恢复,这里显式标注 noYuanRecover。
 */
export function tianjiGauntlet(
  player: CombatantSnap, foes: readonly CombatantSnap[], rng: RandomService
): TianjiReport {
  const rules = tianjiRules()
  const report = runGauntlet(player, foes, undefined, rules.healBetweenPct, rng)
  // healBetweenPct = 0 时 gauntlet 不恢复血量;真元本就不恢复,故两处皆恒 false
  return { ...report, recoverBetween: false, yuanRecoverBetween: false }
}
